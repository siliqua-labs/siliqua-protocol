// The market question as an object: a GPU die, a threshold plane above it and a series that
// moves across the plane. After docs/references/siliqua-markets-hero.html. The series is
// generated, never data.
import type * as THREE from "three";
import { ease, type SceneDef } from "./mount";
import { contactShadow, edge, flat, lacquer, linear } from "./scenes";

const SAMPLES = 56;
const WIDTH = 4.4;
const THRESHOLD = 1.1;
const CORES = 5;
// Burgundy and grey are the YES and NO colours of the probability bars.
const ABOVE = 0x9a0f33;
const BELOW = 0x8f8f98;

type MarketState = {
  world: THREE.Group;
  cores: THREE.InstancedMesh;
  coreIdle: THREE.Color;
  coreLit: THREE.Color;
  above: THREE.Color;
  below: THREE.Color;
  segments: THREE.InstancedMesh;
  dots: THREE.InstancedMesh;
  head: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  drops: THREE.BufferGeometry;
  // Scratch objects, so a frame allocates nothing.
  matrix: THREE.Matrix4;
  color: THREE.Color;
  from: THREE.Vector3;
  to: THREE.Vector3;
  middle: THREE.Vector3;
  along: THREE.Vector3;
  size: THREE.Vector3;
  turn: THREE.Quaternion;
  up: THREE.Vector3;
};

// Height of sample `i` above or below the threshold at time `t`.
const offset = (i: number, t: number) =>
  Math.sin(i * 0.33 + t * 0.8) * 0.34 +
  Math.sin(i * 0.12 - t * 0.5) * 0.24 +
  Math.sin(i * 0.9 + t * 1.3) * 0.05;

const across = (i: number) => (i / (SAMPLES - 1) - 0.5) * WIDTH;

export const marketScene: SceneDef<MarketState> = {
  aspect: 0.62,
  fill: true,
  camera: { position: [4.25, 3.3, 5.75], lookAt: [0, 0.42, 0] },
  build(T, scene, track) {
    const world = new T.Group();
    world.add(contactShadow(T, track, 4.7, -0.5));

    const dieGeometry = track(new T.BoxGeometry(3.4, 0.16, 3.4));
    world.add(new T.Mesh(dieGeometry, lacquer(T, track, 0x151517)));
    world.add(
      new T.LineSegments(
        track(new T.EdgesGeometry(dieGeometry)),
        edge(T, track, 0xd25a76, 0.9),
      ),
    );

    const cores = track(
      new T.InstancedMesh(
        track(new T.BoxGeometry(0.42, 0.08, 0.42)),
        // White, so each core shows its own instance colour.
        lacquer(T, track, 0xffffff, { roughness: 0.35 }),
        CORES * CORES,
      ),
    );
    world.add(cores);

    const plane = new T.Mesh(
      track(new T.PlaneGeometry(WIDTH + 0.4, 2.6)),
      flat(T, track, 0x6d001a, 0.07),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = THRESHOLD;
    world.add(plane);
    world.add(
      new T.LineLoop(
        track(
          new T.BufferGeometry().setFromPoints(
            [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ].map(
              ([x = 0, z = 0]) =>
                new T.Vector3((x * (WIDTH + 0.4)) / 2, THRESHOLD, z * 1.3),
            ),
          ),
        ),
        edge(T, track, 0x6d001a, 0.55),
      ),
    );

    // The series: rods and beads, thicker than a one-pixel line.
    const segments = track(
      new T.InstancedMesh(
        track(new T.CylinderGeometry(0.022, 0.022, 1, 8)),
        flat(T, track, 0xffffff),
        SAMPLES - 1,
      ),
    );
    const dots = track(
      new T.InstancedMesh(
        track(new T.SphereGeometry(0.048, 12, 12)),
        flat(T, track, 0xffffff),
        SAMPLES,
      ),
    );
    const head = new T.Mesh(
      track(new T.SphereGeometry(0.13, 20, 20)),
      flat(T, track, 0xffffff, 0.35),
    );

    const drops = track(new T.BufferGeometry());
    for (const name of ["position", "color"])
      drops.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(SAMPLES * 6), 3),
      );
    const dropLines = new T.LineSegments(
      drops,
      track(
        new T.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.5,
          toneMapped: false,
        }),
      ),
    );
    // Their bounds change every frame.
    for (const moving of [segments, dots, dropLines])
      moving.frustumCulled = false;
    world.add(segments, dots, head, dropLines);
    scene.add(world);

    return {
      world,
      cores,
      coreIdle: linear(T, 0x4d0013),
      coreLit: linear(T, 0xc2365a),
      above: linear(T, ABOVE),
      below: linear(T, BELOW),
      segments,
      dots,
      head,
      drops,
      matrix: new T.Matrix4(),
      color: new T.Color(),
      from: new T.Vector3(),
      to: new T.Vector3(),
      middle: new T.Vector3(),
      along: new T.Vector3(),
      size: new T.Vector3(),
      turn: new T.Quaternion(),
      up: new T.Vector3(0, 1, 0),
    };
  },
  frame(s, f) {
    // A still frame with the series on both sides of the plane.
    const t = f.reduced ? 2.2 : f.time;
    const positions = s.drops.getAttribute("position");
    const colors = s.drops.getAttribute("color");

    for (let i = 0; i < SAMPLES; i++) {
      const value = offset(i, t);
      const color = value > 0 ? s.above : s.below;
      s.to.set(across(i), THRESHOLD + value, 0);
      s.dots.setMatrixAt(i, s.matrix.makeTranslation(s.to));
      s.dots.setColorAt(i, color);
      positions.setXYZ(i * 2, s.to.x, s.to.y, 0);
      positions.setXYZ(i * 2 + 1, s.to.x, THRESHOLD, 0);
      colors.setXYZ(i * 2, color.r, color.g, color.b);
      colors.setXYZ(i * 2 + 1, color.r, color.g, color.b);
      if (i > 0) {
        s.along.subVectors(s.to, s.from);
        s.size.set(1, s.along.length(), 1);
        s.turn.setFromUnitVectors(s.up, s.along.normalize());
        s.middle.addVectors(s.from, s.to).multiplyScalar(0.5);
        s.segments.setMatrixAt(
          i - 1,
          s.matrix.compose(s.middle, s.turn, s.size),
        );
        s.segments.setColorAt(i - 1, color);
      }
      s.from.copy(s.to);
    }
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    for (const mesh of [s.dots, s.segments]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    // The latest sample pulses.
    s.head.position.copy(s.from);
    s.head.scale.setScalar(f.reduced ? 1 : 0.85 + 0.35 * Math.sin(t * 4) ** 2);
    s.head.material.color.copy(offset(SAMPLES - 1, t) > 0 ? s.above : s.below);

    for (let row = 0; row < CORES; row++)
      for (let column = 0; column < CORES; column++) {
        const i = row * CORES + column;
        const beat = 0.5 + 0.5 * Math.sin(t * 1.6 + row * 0.7 + column * 0.9);
        s.matrix
          .makeScale(1, 1 + beat * 1.4, 1)
          .setPosition(
            (column - 2) * 0.58,
            0.12 + beat * 0.04,
            (row - 2) * 0.58,
          );
        s.cores.setMatrixAt(i, s.matrix);
        s.cores.setColorAt(
          i,
          s.color.copy(s.coreIdle).lerp(s.coreLit, beat ** 3),
        );
      }
    s.cores.instanceMatrix.needsUpdate = true;
    if (s.cores.instanceColor) s.cores.instanceColor.needsUpdate = true;

    const entered = f.reduced ? 1 : ease(Math.min(1, t / 1.2));
    s.world.scale.setScalar(0.88 + entered * 0.12);
    s.world.rotation.y =
      -0.55 + Math.sin(t * 0.18) * 0.22 + f.pointer.x + (1 - entered) * -0.5;
    s.world.rotation.x = f.pointer.y * 0.3;
  },
};
