import type * as THREE from "three";
import { rng } from "../../lib/rng";
import { ease, type SceneDef } from "./mount";
import { lacquer, linear, radialTexture, texture } from "./scenes";

// Methodology schematic, after docs/references/siliqua-methodology-3d.html. Price sources orbit
// an index core and stream samples into it; outliers burst on the bound; three rings stand for
// the operators; the segmented ring is the narrative split. Every count and weight is
// illustrative, never data.
const BOUND = 2.4;
const SOURCES = 9;
const OUTLIERS = new Set([2, 6]);
const PER_SOURCE = 9;
// Points drawn behind each sample, to read as a comet tail.
const TAIL = 5;
// Share of its journey after which a rejected sample hits the bound.
const HIT = 0.65;
const WEIGHTS = [3400, 2600, 1900, 1200, 700, 200];
const SEGMENT_COLORS = [
  0x4d0013, 0x8e0f2d, 0xbd2f55, 0xdb6281, 0xea9aad, 0xaeaeb6,
];
const BEAT_SECONDS = 2.4;
const STILL_TIME = 7.3;
const TURN = Math.PI * 2;

// Shaders write straight to the sRGB canvas, so these colours are not converted to linear.
const SAMPLE = [0.6, 0.04, 0.19] as const;
const REJECTED = [0.93, 0.5, 0.02] as const;

type Source = {
  radius: number;
  tilt: THREE.Euler;
  start: number;
  speed: number;
  out: boolean;
  chip: THREE.Group;
  flare: THREE.Mesh | null;
  flow: { speed: number; phase: number; bend: THREE.Vector3 };
};

type MethodState = {
  world: THREE.Group;
  orbits: THREE.Group;
  sources: Source[];
  points: THREE.BufferGeometry;
  core: THREE.Mesh;
  coreMaterial: THREE.MeshPhysicalMaterial;
  cage: THREE.Mesh;
  glow: THREE.Sprite;
  operators: { ring: THREE.Mesh; material: THREE.MeshBasicMaterial }[];
  shell: THREE.Mesh;
  narratives: THREE.Group;
  segments: THREE.Mesh[];
  look: { x: number; y: number };
  // Reused every frame so the loop does not allocate.
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  // The way a flat ring faces before it is turned.
  forward: THREE.Vector3;
};

const fraction = (v: number) => v - Math.floor(v);

export const methodScene: SceneDef<MethodState> = {
  aspect: 0.58,
  fill: true,
  camera: { position: [0, 4, 18], lookAt: [0, -1.05, 0] },
  build(T, scene, track) {
    const world = new T.Group();
    const random = rng(7);
    // Unlit, so lines keep their colour against the white page.
    const line = (color: number, opacity: number) =>
      track(
        new T.MeshBasicMaterial({
          color: linear(T, color),
          transparent: true,
          opacity,
          depthWrite: false,
          toneMapped: false,
          side: T.DoubleSide,
        }),
      );
    const metal = lacquer(T, track, 0x3d0012, {
      metalness: 0.7,
      roughness: 0.25,
    });

    // A faint contact shadow is all that grounds the model.
    const shadow = new T.Mesh(
      track(new T.PlaneGeometry(15.5, 11)),
      line(0x3d0012, 0.17),
    );
    shadow.material.map = texture(
      T,
      track,
      radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,.6)"),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -2.8;
    world.add(shadow);

    const coreMaterial = lacquer(T, track, 0x9a0f33, {
      flatShading: true,
      metalness: 0.35,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      emissive: linear(T, 0x8e0f2d),
      emissiveIntensity: 0.5,
    });
    const core = new T.Mesh(
      track(new T.IcosahedronGeometry(0.9, 0)),
      coreMaterial,
    );
    const cageMaterial = line(0x6d001a, 0.38);
    cageMaterial.wireframe = true;
    const cage = new T.Mesh(
      track(new T.IcosahedronGeometry(1.18, 1)),
      cageMaterial,
    );
    const glow = new T.Sprite(
      track(
        new T.SpriteMaterial({
          map: texture(
            T,
            track,
            radialTexture("rgba(224,72,107,.34)", "rgba(224,72,107,.1)"),
          ),
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    );
    world.add(glow, core, cage);

    const operators = [1.45, 1.66, 1.87].map((radius, i) => {
      const material = line(0x9a0f33, 0.4);
      const ring = new T.Mesh(
        track(new T.TorusGeometry(radius, 0.032, 12, 128)),
        material,
      );
      // A bright bead shows which way each ring turns.
      const bead = new T.Mesh(
        track(new T.SphereGeometry(0.075, 16, 12)),
        metal,
      );
      bead.position.x = radius;
      ring.add(bead);
      ring.rotation.set(0.9 + i * 0.75, i * 1.1, 0);
      world.add(ring);
      return { ring, material };
    });

    // The bound: a glass bubble that shows only at its rim.
    const shell = new T.Mesh(
      track(new T.SphereGeometry(BOUND, 48, 32)),
      track(
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          vertexShader: `varying vec3 n; varying vec3 v;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  n = normalize(normalMatrix * normal);
  v = -p.xyz;
  gl_Position = projectionMatrix * p;
}`,
          fragmentShader: `varying vec3 n; varying vec3 v;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(n), normalize(v))), 3.0);
  gl_FragColor = vec4(0.66, 0.1, 0.24, rim * 0.42 + 0.012);
}`,
        }),
      ),
    );
    const latitude = line(0x8e0f2d, 0.07);
    latitude.wireframe = true;
    shell.add(new T.Mesh(track(new T.SphereGeometry(BOUND, 24, 12)), latitude));
    world.add(shell);

    const orbits = new T.Group();
    world.add(orbits);
    const orbitGeo = track(new T.TorusGeometry(1, 0.0018, 4, 160));
    const orbitMaterial = line(0x3d1a24, 0.2);
    const board = track(new T.BoxGeometry(0.68, 0.1, 0.68));
    const die = track(new T.BoxGeometry(0.36, 0.09, 0.36));
    const flareGeo = track(new T.RingGeometry(0.34, 0.42, 48));
    const graphite = lacquer(T, track, 0x1c1c1e, {
      metalness: 0.7,
      roughness: 0.3,
    });
    const valid = lacquer(T, track, 0xb0123c, {
      emissive: linear(T, 0x8e0f2d),
      emissiveIntensity: 0.4,
    });
    const rejected = lacquer(T, track, 0xf59b0c, {
      emissive: linear(T, 0xd97a00),
      emissiveIntensity: 0.4,
    });
    const sources = Array.from({ length: SOURCES }, (_, i): Source => {
      const out = OUTLIERS.has(i);
      const radius = 3.9 + (i % 3) * 0.7;
      const tilt = new T.Euler(
        ((i % 3) - 1) * 0.42 + 0.12,
        i * 0.7,
        (i % 2 ? 1 : -1) * (0.2 + (i % 4) * 0.1),
      );
      const orbit = new T.Mesh(orbitGeo, orbitMaterial);
      orbit.rotation.copy(tilt);
      orbit.rotateX(Math.PI / 2);
      orbit.scale.setScalar(radius);
      orbits.add(orbit);

      const chip = new T.Group();
      chip.add(new T.Mesh(board, graphite));
      const face = new T.Mesh(die, out ? rejected : valid);
      face.position.y = 0.07;
      chip.add(face);
      orbits.add(chip);

      let flare: THREE.Mesh | null = null;
      if (out) {
        flare = new T.Mesh(flareGeo, line(0xe8890c, 0));
        world.add(flare);
      }
      return {
        radius,
        tilt,
        start: (i / SOURCES) * TURN,
        speed: (0.1 + (i % 4) * 0.035) * (i % 2 ? 1 : -1),
        out,
        chip,
        flare,
        flow: {
          speed: 0.2 + random() * 0.1,
          phase: random(),
          bend: new T.Vector3(
            random() - 0.5,
            random() - 0.5,
            random() - 0.5,
          ).multiplyScalar(2.2),
        },
      };
    });

    const total = SOURCES * PER_SOURCE * TAIL;
    const points = track(new T.BufferGeometry());
    for (const [name, size] of [
      ["position", 3],
      ["tint", 3],
      ["size", 1],
      ["alpha", 1],
    ] as const)
      points.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(total * size), size),
      );
    const viewport = { value: 1 };
    const pointMaterial = track(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { height: viewport },
        // The projection term converts a size in scene units to pixels at any zoom.
        vertexShader: `attribute vec3 tint; attribute float size; attribute float alpha;
uniform float height; varying vec3 c; varying float a;
void main() {
  c = tint; a = alpha;
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * height * 0.5 * projectionMatrix[1][1] / -p.z;
  gl_Position = projectionMatrix * p;
}`,
        fragmentShader: `varying vec3 c; varying float a;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(c, (smoothstep(0.55, 0.2, r) + pow(1.0 - r, 2.0) * 0.3) * a);
}`,
      }),
    );
    const stream = new T.Points(points, pointMaterial);
    stream.frustumCulled = false;
    const buffer = new T.Vector2();
    // Point sizes are in pixels, so they follow the canvas as it is resized.
    stream.onBeforeRender = (renderer) => {
      viewport.value = renderer.getDrawingBufferSize(buffer).y;
    };
    world.add(stream);

    // Narrative ring: arc length and height both follow the weight.
    const narratives = new T.Group();
    narratives.position.y = -2.35;
    let from = 0;
    const segments = WEIGHTS.map((weight, i) => {
      const length = (weight / 10_000) * TURN;
      const gap = Math.min(0.05, length / 4);
      const shape = new T.Shape();
      shape.absarc(0, 0, 6.15, from + gap / 2, from + length - gap / 2, false);
      shape.absarc(0, 0, 5.6, from + length - gap / 2, from + gap / 2, true);
      from += length;
      const color = SEGMENT_COLORS[i] ?? 0x8a8a90;
      const mesh = new T.Mesh(
        track(
          new T.ExtrudeGeometry(shape, {
            depth: 0.1 + (weight / 3400) * 0.38,
            bevelEnabled: true,
            bevelThickness: 0.025,
            bevelSize: 0.025,
            bevelSegments: 2,
            curveSegments: 48,
          }),
        ),
        lacquer(T, track, color, {
          emissive: linear(T, color),
          emissiveIntensity: 0.08,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      narratives.add(mesh);
      return mesh;
    });
    world.add(narratives);

    scene.add(world);
    scene.add(new T.HemisphereLight(0xffffff, 0x1a1a1a, 0.5 * Math.PI));
    return {
      world,
      orbits,
      sources,
      points,
      core,
      coreMaterial,
      cage,
      glow,
      operators,
      shell,
      narratives,
      segments,
      look: { x: 0, y: 0 },
      at: new T.Vector3(),
      turn: new T.Quaternion(),
      forward: new T.Vector3(0, 0, 1),
    };
  },
  frame(s, f) {
    const time = f.reduced ? STILL_TIME : f.time;
    // Everything unfolds from the core on first view.
    const grow = f.reduced ? 1 : ease(Math.min(1, f.time / 1.8));
    s.look.x += (f.pointer.x * 4 - s.look.x) * 0.05;
    s.look.y += (f.pointer.y * 4 - s.look.y) * 0.05;
    s.world.rotation.y = time * 0.07 + (f.reduced ? 0 : s.look.x * 0.45);
    s.world.rotation.x = f.reduced ? 0 : s.look.y * 0.06;

    // One heartbeat per accepted value.
    const beat = fraction(time / BEAT_SECONDS);
    const pulse = f.reduced ? 0.3 : Math.exp(-beat * 5);
    s.core.rotation.set(time * 0.22, time * 0.5, 0);
    s.core.scale.setScalar(grow * (1 + pulse * 0.16));
    s.coreMaterial.emissiveIntensity = 0.35 + pulse * 1.1;
    s.cage.rotation.set(-time * 0.18, -time * 0.27, time * 0.1);
    s.cage.scale.setScalar(grow * (1 + pulse * 0.05));
    s.glow.scale.setScalar(grow * (4.2 + pulse * 1.8));

    s.operators.forEach(({ ring, material }, i) => {
      ring.rotation.z = time * (0.55 - i * 0.12) * (i % 2 ? -1 : 1);
      ring.scale.setScalar(grow);
      // The three operators light up one after another.
      const since = fraction(beat - 0.15 - i * 0.22);
      material.opacity = 0.4 + Math.exp(-since * 9) * 0.6;
    });
    s.shell.scale.setScalar(0.4 + grow * 0.6);
    s.orbits.scale.setScalar(0.55 + grow * 0.45);

    const position = s.points.getAttribute("position");
    const tint = s.points.getAttribute("tint");
    const size = s.points.getAttribute("size");
    const alpha = s.points.getAttribute("alpha");
    let index = 0;
    for (const source of s.sources) {
      const angle = source.start + time * source.speed;
      s.at
        .set(
          Math.cos(angle) * source.radius,
          0,
          Math.sin(angle) * source.radius,
        )
        .applyEuler(source.tilt);
      source.chip.position.copy(s.at);
      source.chip.quaternion
        .setFromEuler(source.tilt)
        .multiply(s.turn.setFromAxisAngle(source.chip.up, -angle));

      const { speed, phase, bend } = source.flow;
      const lead = fraction(time * speed + phase);
      const distance = s.at.length() * (0.55 + grow * 0.45);
      // How far in a rejected sample gets before the bound stops it.
      const wall = 1 - BOUND / Math.max(distance, BOUND + 0.5);
      const color = source.out ? REJECTED : SAMPLE;
      for (let sample = 0; sample < PER_SOURCE; sample++) {
        const t = fraction(lead + sample / PER_SOURCE);
        for (let k = 0; k < TAIL; k++, index++) {
          const u = Math.max(0, t - k * 0.014);
          let travel = ease(u);
          let fade = Math.min(1, u / 0.08, (1 - u) / 0.12);
          if (source.out) {
            const back = Math.max(0, (u - HIT) / (1 - HIT));
            travel = wall * Math.min(1, u / HIT) * (1 - 0.35 * ease(back));
            fade = Math.min(1, u / 0.08) * (1 - back);
          }
          // Samples swing out on the way in; rejected ones fly straight.
          const swing = source.out ? 0 : Math.sin(Math.PI * travel) * 0.55;
          const near = (1 - travel) * (0.55 + grow * 0.45);
          position.setXYZ(
            index,
            s.at.x * near + bend.x * swing,
            s.at.y * near + bend.y * swing,
            s.at.z * near + bend.z * swing,
          );
          tint.setXYZ(index, color[0], color[1], color[2]);
          size.setX(index, 0.24 * (1 - k / (TAIL + 1)));
          alpha.setX(index, Math.max(0, fade) * (1 - k / TAIL) * grow);
        }
      }

      if (source.flare) {
        const since = fraction((lead - HIT) * PER_SOURCE);
        source.flare.position.copy(s.at).setLength(BOUND);
        // Face outward from the core, flat against the bound.
        source.flare.quaternion.setFromUnitVectors(s.forward, s.at.normalize());
        source.flare.scale.setScalar(0.3 + since * 1.5);
        (source.flare.material as THREE.MeshBasicMaterial).opacity =
          (1 - since) ** 2 * grow;
      }
    }
    position.needsUpdate = true;
    tint.needsUpdate = true;
    size.needsUpdate = true;
    alpha.needsUpdate = true;

    s.narratives.rotation.y = -time * 0.12;
    s.narratives.scale.setScalar(0.6 + grow * 0.4);
    // A highlight walks round the narratives, lifting one at a time.
    const lit = (time / 1.3) % s.segments.length;
    s.segments.forEach((segment, i) => {
      const lift = Math.max(0, 1 - Math.abs(lit - i - 0.5) * 1.6);
      segment.position.y = f.reduced ? 0 : ease(lift) * 0.4;
      (segment.material as THREE.MeshPhysicalMaterial).emissiveIntensity =
        0.08 + lift * 0.35;
    });
  },
};
