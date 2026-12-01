// Layered instrument panel: three wedges are the operators, the white track round the dome
// holds the values kept, and a wedge pushed out onto the dark ring is dropped. Pulses run
// from each operator to the centre. The drift is generated, never report data, so no wallet
// or slot time is printed on the model.
import type * as THREE from "three";
import { rng } from "../../lib/rng";
import { ease, type SceneDef } from "./mount";
import {
  CENTRE,
  DECOR,
  decorCanvas,
  drawRow,
  MODULES,
  OUTLINE,
  PANELS,
  type Point,
  rockCanvas,
  SHADOW,
  shadowCanvas,
  sweepCanvas,
  TRACES,
  tabCanvas,
  tagCanvas,
  WINDOW,
} from "./oracleArt";
import { canvas2d, colorTexture, linear } from "./scenes";

const TAU = Math.PI * 2;
// Design pixels per scene unit.
const PIXELS = 84;
// Height of the top face of the white plate, and of the artwork printed above the panels.
const TOP = 0.09;
const PRINT = TOP + 0.034;

// Radius of the white track, and how far a wedge may sit from it and still be kept. The
// distance stands for the contract tolerance: the readout shows offset / TOLERANCE percent.
const TRACK = 0.87;
const TOLERANCE = 0.12;
// Lands a dropped wedge on the dark ring, where its white shows.
const DRIFT = 0.23;
// Every 9 seconds one operator is pushed out for a while.
const CYCLE = 9;
const OPERATORS = 3;
const PULSES = 3;
const BARS = 22;
const BLOCKS = 9;
const DOME = { radius: 0.8, height: 0.34, base: 0.1 };

const unitX = (x: number) => (x - CENTRE[0]) / PIXELS;
const unitY = (y: number) => (CENTRE[1] - y) / PIXELS;
// Height of the dome above its rim, `r` units from the centre.
const domeHeight = (r: number) => {
  const curve = (DOME.radius ** 2 + DOME.height ** 2) / (2 * DOME.height);
  return Math.sqrt(curve ** 2 - r ** 2) - (curve - DOME.height);
};

type Signer = {
  wedge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  lamp: THREE.MeshStandardMaterial;
  // Signal path in scene units, with the distance covered at each point.
  path: { x: number; y: number; at: number }[];
  pulses: THREE.Mesh[];
  pulse: THREE.MeshBasicMaterial;
  row: {
    context: CanvasRenderingContext2D;
    texture: THREE.Texture;
    group: THREE.Group;
  };
  offset: number;
};

// Something that turns: radians per second, or radians per eased step when stepped.
type Spinner = { part: THREE.Object3D; speed: number; period?: number };
type Needle = { part: THREE.Object3D; centre: number; swing: number };

type OracleState = {
  world: THREE.Group;
  signers: Signer[];
  spinners: Spinner[];
  needles: Needle[];
  tethers: THREE.BufferGeometry;
  floating: THREE.Group[];
  sweep: THREE.Object3D;
  lens: THREE.MeshPhysicalMaterial;
  halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  blinkers: THREE.MeshBasicMaterial[];
  bars: THREE.InstancedMesh;
  blocks: THREE.InstancedMesh;
  terrain: THREE.Texture;
  dummy: THREE.Object3D;
  colour: {
    kept: THREE.Color;
    dropped: THREE.Color;
    faded: THREE.Color;
    dark: THREE.Color;
    idle: THREE.Color;
  };
  last: number;
  drawn: number;
};

// Joins the plain meshes that share a material and never move against each other, so the
// hundreds of small parts cost a few draw calls. `anchors` are the objects that do move.
function mergeStatic(
  T: typeof THREE,
  root: THREE.Object3D,
  anchors: Set<THREE.Object3D>,
  materials: Set<THREE.Material>,
) {
  root.updateMatrixWorld(true);
  const buckets = new Map<THREE.Object3D, Map<THREE.Material, THREE.Mesh[]>>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || o instanceof T.InstancedMesh) return;
    if (Array.isArray(o.material) || !materials.has(o.material)) return;
    let anchor = o.parent;
    while (anchor && !anchors.has(anchor)) anchor = anchor.parent;
    if (!anchor) return;
    const byMaterial = buckets.get(anchor) ?? new Map();
    buckets.set(anchor, byMaterial);
    byMaterial.set(o.material, [...(byMaterial.get(o.material) ?? []), o]);
  });
  for (const [anchor, byMaterial] of buckets) {
    const inverse = anchor.matrixWorld.clone().invert();
    for (const [material, meshes] of byMaterial) {
      const positions: number[] = [];
      const normals: number[] = [];
      for (const mesh of meshes) {
        const part = mesh.geometry.index
          ? mesh.geometry.toNonIndexed()
          : mesh.geometry.clone();
        part.applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
        for (const v of part.getAttribute("position").array) positions.push(v);
        for (const v of part.getAttribute("normal").array) normals.push(v);
        mesh.removeFromParent();
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(positions, 3),
      );
      geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
      anchor.add(new T.Mesh(geometry, material));
    }
  }
}

export const oracleScene: SceneDef<OracleState> = {
  aspect: 1,
  fill: true,
  room: true,
  camera: { position: [0.08, 0.36, 11.3], lookAt: [0.08, -0.12, 0] },
  build(T, scene, track, key) {
    const world = new T.Group();
    world.rotation.order = "YXZ";
    // Softer surroundings than the other scenes, so layers cast readable shadows.
    scene.environmentIntensity = 0.55;
    scene.add(world, new T.AmbientLight(0xffffff, 0.35));
    // The key light rides on the plate, so shadows stay put while the model turns.
    key.intensity = 2.1;
    key.position.set(-4.5, 5.5, 7);
    key.castShadow = true;
    key.shadow.radius = 4;
    Object.assign(key.shadow.camera, {
      left: -4.5,
      right: 4.5,
      top: 4.5,
      bottom: -4.5,
      near: 1,
      far: 25,
    });
    world.add(key, key.target);

    const matte = (colour: number, roughness = 0.45, metalness = 0) =>
      new T.MeshStandardMaterial({
        color: linear(T, colour),
        roughness,
        metalness,
      });
    const gloss = (
      colour: number,
      extra: THREE.MeshPhysicalMaterialParameters = {},
    ) =>
      new T.MeshPhysicalMaterial({
        color: linear(T, colour),
        roughness: 0.28,
        clearcoat: 0.9,
        ...extra,
      });
    const unlit = (colour: number, opacity = 1) =>
      new T.MeshBasicMaterial({
        color: linear(T, colour),
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity === 1,
      });
    const white = matte(0xf5f5f6, 0.38);
    const pale = matte(0xe4e5e9, 0.4);
    const grey = matte(0xa9adb6, 0.4, 0.3);
    const dark = matte(0x1a1c21, 0.38, 0.35);
    const black = matte(0x0b0c0f, 0.5, 0.2);
    const steel = matte(0x4a4e58, 0.3, 0.75);
    const burgundy = gloss(0xa3193f);
    const rock = colorTexture(T, track, rockCanvas());

    const add = <M extends THREE.Object3D>(
      object: M,
      parent: THREE.Object3D = world,
      x = 0,
      y = 0,
      z = 0,
    ) => {
      object.position.set(x, y, z);
      parent.add(object);
      return object;
    };
    const group = (parent: THREE.Object3D = world, x = 0, y = 0, z = 0) =>
      add(new T.Group(), parent, x, y, z);
    // A group placed at a design pixel.
    const spot = (x: number, y: number, z = PRINT) =>
      group(world, unitX(x), unitY(y), z);
    const box = (
      w: number,
      h: number,
      d: number,
      material: THREE.Material,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
      z = 0,
    ) => add(new T.Mesh(new T.BoxGeometry(w, h, d), material), parent, x, y, z);
    // A disc standing on `z`.
    const disc = (
      radius: number,
      height: number,
      z: number,
      material: THREE.Material,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
    ) =>
      add(
        new T.Mesh(
          new T.CylinderGeometry(radius, radius, height, 64).rotateX(
            Math.PI / 2,
          ),
          material,
        ),
        parent,
        x,
        y,
        z + height / 2,
      );
    // A solid standing on `z`.
    const extrude = (
      shape: THREE.Shape,
      z: number,
      depth: number,
      bevel: number,
      material: THREE.Material | THREE.Material[],
      parent: THREE.Object3D = world,
    ) =>
      add(
        new T.Mesh(
          new T.ExtrudeGeometry(shape, {
            depth,
            bevelEnabled: true,
            bevelSize: bevel,
            bevelThickness: bevel,
            bevelSegments: 2,
            curveSegments: 96,
          }),
          material,
        ),
        parent,
        0,
        0,
        z + bevel,
      );
    const polygon = (points: Point[], scale = 1) =>
      new T.Shape(
        points.map(
          ([x, y]) => new T.Vector2(unitX(x) * scale, unitY(y) * scale),
        ),
      );
    // A full ring, or a sector of one when `length` is given.
    const ring = (
      inner: number,
      outer: number,
      z: number,
      height: number,
      material: THREE.Material,
      parent: THREE.Object3D,
      from = 0,
      length?: number,
    ) => {
      const shape = new T.Shape();
      if (length === undefined) {
        shape.absarc(0, 0, outer, 0, TAU, false);
        const hole = new T.Path();
        hole.absarc(0, 0, inner, 0, TAU, true);
        shape.holes.push(hole);
      } else {
        shape.absarc(0, 0, outer, from, from + length, false);
        shape.absarc(0, 0, inner, from + length, from, true);
        shape.closePath();
      }
      return extrude(shape, z, height, 0.006, material, parent);
    };
    const instances = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      count: number,
      place: (i: number, o: THREE.Object3D) => void,
      parent: THREE.Object3D,
    ) => {
      const mesh = track(new T.InstancedMesh(geometry, material, count));
      const o = new T.Object3D();
      for (let i = 0; i < count; i++) {
        o.position.set(0, 0, 0);
        o.rotation.set(0, 0, 0);
        o.scale.set(1, 1, 1);
        place(i, o);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      parent.add(mesh);
      return mesh;
    };
    // Ticks round a circle; every fifth is longer.
    const ticks = (
      w: number,
      h: number,
      material: THREE.Material,
      count: number,
      radius: number,
      z: number,
      parent: THREE.Object3D,
    ) =>
      instances(
        new T.BoxGeometry(w, h, 0.006),
        material,
        count,
        (i, o) => {
          const a = (i / count) * TAU;
          o.position.set(Math.cos(a) * radius, Math.sin(a) * radius, z);
          o.rotation.z = a - Math.PI / 2;
          o.scale.y = i % 5 ? 1 : 1.7;
        },
        parent,
      );
    // A flat picture, clear where its canvas is clear.
    const picture = (
      w: number,
      h: number,
      map: THREE.Texture,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
      z = 0,
    ) =>
      add(
        new T.Mesh(
          new T.PlaneGeometry(w, h),
          new T.MeshBasicMaterial({
            map,
            transparent: true,
            depthWrite: false,
          }),
        ),
        parent,
        x,
        y,
        z,
      );

    // A thin shadow behind the model. It stays still while the plate turns.
    picture(
      SHADOW.size / PIXELS,
      SHADOW.size / PIXELS,
      colorTexture(T, track, shadowCanvas()),
      scene,
      unitX(SHADOW.x) + 0.18,
      unitY(SHADOW.y) - 0.34,
      -0.9,
    );

    // The plate, the two sheets stacked under it and the panels on top.
    extrude(polygon(OUTLINE, 0.975), -0.3, 0.07, 0.015, black);
    extrude(polygon(OUTLINE, 1.012), -0.2, 0.05, 0.015, grey);
    extrude(polygon(OUTLINE), -0.11, 0.15, 0.025, [white, pale]);
    // The top tab sits above the plate; the others peek out from under it.
    for (const [i, points] of MODULES.entries())
      extrude(polygon(points), -0.14, i === 0 ? 0.27 : 0.19, 0.012, black);
    for (const points of PANELS)
      extrude(polygon(points), TOP - 0.004, 0.024, 0.006, white);
    const span = DECOR.size / PIXELS;
    picture(
      span,
      span,
      colorTexture(T, track, decorCanvas()),
      world,
      unitX(DECOR.x + DECOR.size / 2),
      unitY(DECOR.y + DECOR.size / 2),
      PRINT,
    );
    picture(
      0.92,
      0.17,
      colorTexture(T, track, tabCanvas()),
      world,
      unitX(302),
      unitY(155),
      0.165,
    );

    // Terrain window.
    const terrain = track(rock.clone());
    terrain.wrapS = T.RepeatWrapping;
    terrain.wrapT = T.RepeatWrapping;
    terrain.repeat.set(0.9, 0.9);
    extrude(polygon(WINDOW), TOP, 0.035, 0.012, dark);
    add(
      new T.Mesh(
        new T.ShapeGeometry(polygon(WINDOW)),
        new T.MeshStandardMaterial({ map: terrain, roughness: 0.7 }),
      ),
      world,
      0,
      0,
      TOP + 0.062,
    );

    // Chips with their pins along the rim panels.
    const random = rng(23);
    const chips: Point[] = [
      [150, 176],
      [138, 196],
      [105, 205],
      [366, 176],
      [404, 196],
      [472, 246],
      [110, 340],
      [126, 366],
      [142, 398],
      [350, 492],
      [372, 478],
      [388, 430],
      [452, 318],
      [92, 232],
      [236, 168],
      [318, 168],
      [96, 288],
    ];
    for (const [px, py] of chips) {
      const chip = spot(px, py);
      chip.rotation.z = Math.atan2(unitY(py), unitX(px)) + Math.PI / 2;
      const width = 0.08 + random() * 0.14;
      box(width, 0.035, 0.022, random() < 0.5 ? dark : pale, chip);
      const pins = 3 + Math.floor(random() * 4);
      for (let i = 0; i < pins; i++)
        box(
          0.014,
          0.03,
          0.012,
          steel,
          chip,
          -width / 2 + 0.01 + i * 0.028,
          0.05,
        );
    }

    const spinners: Spinner[] = [];
    const needles: Needle[] = [];

    const gauge = (px: number, py: number, radius: number, speed: number) => {
      const at = spot(px, py);
      const r = radius / PIXELS;
      disc(r + 0.04, 0.03, 0, pale, at);
      ring(r * 0.94, r + 0.012, 0.03, 0.022, steel, at);
      disc(r * 0.94, 0.012, 0.028, white, at);
      const face = group(at);
      ticks(0.006, r * 0.14, black, 40, r * 0.78, 0.045, face);
      spinners.push({ part: face, speed: speed * 0.2 });
      const sector = group(at);
      ring(r * 0.12, r * 0.62, 0.042, 0.006, burgundy, sector, 0, 0.8);
      needles.push({ part: sector, centre: speed, swing: 0.9 });
      const needle = group(at, 0, 0, 0.065);
      box(0.012, r * 0.82, 0.006, black, needle, 0, r * 0.34);
      spinners.push({ part: needle, speed });
      disc(r * 0.1, 0.03, 0.05, black, at);
      return at;
    };
    // The large gauge carries a hexagonal dial.
    add(
      new T.Mesh(new T.RingGeometry(0.19, 0.2, 6), unlit(0x1a1c21)),
      gauge(436, 225, 31, -0.55),
      0,
      0,
      0.052,
    );
    gauge(138, 176, 12, 0.9);
    gauge(68, 248, 11, -0.7);
    gauge(432, 176, 11, 1.2);
    gauge(397, 441, 9, 0.8);

    // Knobs down the left flank.
    for (const [i, [px, py]] of (
      [
        [97, 343],
        [105, 362],
        [114, 381],
      ] as const
    ).entries()) {
      const knob = spot(px, py);
      disc(0.075, 0.025, 0, pale, knob);
      const turn = group(knob);
      disc(0.052, 0.05, 0.01, white, turn);
      box(0.012, 0.045, 0.008, black, turn, 0, 0.025, 0.064);
      needles.push({ part: turn, centre: i, swing: 1.6 });
    }

    // One port and lamp per operator.
    const lamps = Array.from({ length: OPERATORS }, (_, i) => {
      const port = spot(458 + i * 19, 277);
      disc(0.096, 0.035, 0, dark, port);
      ring(0.06, 0.082, 0.035, 0.016, white, port);
      const lamp = matte(0xa3193f, 0.25);
      disc(0.042, 0.04, 0.025, lamp, port);
      return lamp;
    });

    // Screws.
    for (const [px, py] of [
      [118, 168],
      [448, 168],
      [56, 256],
      [508, 252],
      [232, 534],
      [322, 534],
      [140, 404],
      [418, 408],
    ] as const) {
      const screw = spot(px, py);
      disc(0.036, 0.016, 0, grey, screw);
      box(0.045, 0.008, 0.004, black, screw, 0, 0, 0.018).rotation.z = px;
    }

    // Indicator lights.
    const blinkers = (
      [
        [226, 173],
        [344, 173],
        [80, 262],
        [494, 240],
        [180, 440],
        [364, 524],
      ] as const
    ).map(([px, py]) => {
      const material = unlit(0xa3193f);
      disc(0.018, 0.012, 0, material, spot(px, py));
      return material;
    });

    // Segmented meter on the upper left shoulder.
    const blocks = instances(
      new T.BoxGeometry(0.085, 0.15, 0.04),
      matte(0xffffff, 0.4),
      BLOCKS,
      (i, o) => {
        const a = 1.95 + i * 0.075;
        o.position.set(Math.cos(a) * 1.76, Math.sin(a) * 1.76, PRINT + 0.02);
        o.rotation.z = a - Math.PI / 2;
      },
      world,
    );

    // A dark strip between two design pixels, turned to run from one to the other.
    const strip = (from: Point, to: Point, length: number, z: number) => {
      const at = spot((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, z);
      at.rotation.z = Math.atan2(
        unitY(to[1]) - unitY(from[1]),
        unitX(to[0]) - unitX(from[0]),
      );
      box(length, 0.17, 0.035, black, at);
      return at;
    };
    // Waveform in the lower left module, slats in the right one.
    const bars = instances(
      new T.BoxGeometry(0.018, 0.13, 0.012),
      white,
      BARS,
      (i, o) => o.position.set((i - (BARS - 1) / 2) * 0.042, 0, 0.024),
      strip([159, 460], [213, 532], 1.02, PRINT),
    );
    instances(
      new T.BoxGeometry(0.016, 0.14, 0.014),
      grey,
      17,
      (i, o) => {
        o.position.set((i - 8) * 0.044, 0, 0.025);
        o.rotation.z = -0.55;
      },
      strip([408, 405], [466, 320], 0.84, 0.075),
    );
    // Fine slats along the top edge.
    instances(
      new T.BoxGeometry(0.016, 0.075, 0.016),
      white,
      12,
      (i, o) => o.position.set(unitX(142) + i * 0.046, unitY(154.5), 0.075),
      world,
    );

    // Centre assembly, outside in: deck, segmented ring, dark ring, track, dome, hub.
    const assembly = group(world, 0, 0, TOP);
    disc(1.56, 0.04, 0, pale, assembly);
    ring(1.47, 1.55, 0.04, 0.018, white, assembly);
    ticks(0.008, 0.045, black, 144, 1.455, 0.046, assembly);

    const segments = group(assembly);
    spinners.push({ part: segments, speed: 0.06 });
    let from = 0.1;
    for (let i = 0; from < TAU - 0.25; i++) {
      const length = Math.min(0.18 + random() * 0.5, TAU - from);
      const tall = i % 4 === 0;
      ring(
        1.24,
        tall ? 1.41 : 1.37,
        0.04,
        tall ? 0.085 : 0.045,
        i % 5 === 2 ? grey : white,
        segments,
        from,
        length,
      );
      if (i % 3 === 0)
        ring(
          1.27,
          1.29,
          tall ? 0.13 : 0.09,
          0.008,
          black,
          segments,
          from + 0.03,
          length * 0.7,
        );
      from += length + 0.045;
    }
    for (const [a, length] of [
      [0.7, 0.55],
      [3.9, 0.35],
    ] as const)
      ring(1.415, 1.435, 0.045, 0.02, burgundy, segments, a, length);

    // Thin carrier that advances one step at a time.
    const carrier = group(assembly);
    spinners.push({ part: carrier, speed: TAU / 24, period: 1.7 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const post = group(carrier, Math.cos(a) * 1.455, Math.sin(a) * 1.455);
      post.rotation.z = a;
      box(0.06, 0.13, 0.05, i % 4 ? white : burgundy, post, 0, 0, 0.09);
      box(0.025, 0.08, 0.02, black, post, 0, 0, 0.125);
    }

    ring(1.19, 1.23, 0.04, 0.05, black, assembly);
    const armour = group(assembly);
    spinners.push({ part: armour, speed: -0.09 });
    ring(0.99, 1.19, 0.04, 0.17, dark, armour);
    ticks(0.012, 0.05, steel, 90, 1.045, 0.225, armour);
    for (const [i, [a, length]] of (
      [
        [0.15, 0.75],
        [1.3, 0.42],
        [2.15, 0.9],
        [3.55, 0.5],
        [4.5, 1.05],
      ] as const
    ).entries()) {
      ring(0.97, 1.235, 0.2, 0.055, black, armour, a, length);
      ring(1.09, 1.17, 0.262, 0.012, dark, armour, a + 0.05, length - 0.1);
      ring(
        1.195,
        1.212,
        0.263,
        0.01,
        i % 2 ? white : burgundy,
        armour,
        a + 0.08,
        length * 0.55,
      );
      for (const end of [a + 0.07, a + length - 0.07])
        disc(
          0.022,
          0.014,
          0.272,
          steel,
          armour,
          Math.cos(end) * 1.04,
          Math.sin(end) * 1.04,
        );
    }

    ring(0.93, 0.975, 0.04, 0.06, black, assembly);
    ring(0.835, 0.915, 0.04, 0.08, white, assembly);
    const dashes = group(assembly);
    spinners.push({ part: dashes, speed: 0.22 });
    ticks(0.008, 0.035, black, 80, TRACK, 0.133, dashes);
    ring(0.8, 0.832, 0.04, 0.095, steel, assembly);

    // The dome is a displaced disc, so its texture does not pinch at the top.
    const cap = (scale: number) => {
      const geometry = new T.RingGeometry(0, DOME.radius * scale, 128, 32);
      const position = geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++)
        position.setZ(
          i,
          domeHeight(Math.hypot(position.getX(i), position.getY(i))),
        );
      geometry.computeVertexNormals();
      return geometry;
    };
    const planet = group(assembly, 0, 0, DOME.base);
    spinners.push({ part: planet, speed: -0.07 });
    add(
      new T.Mesh(
        cap(1),
        gloss(0xffffff, {
          map: rock,
          bumpMap: rock,
          bumpScale: 3,
          metalness: 0.45,
          roughness: 0.42,
          clearcoat: 1,
          clearcoatRoughness: 0.08,
        }),
      ),
      planet,
    );
    // Small machinery standing on the dome.
    for (const material of [black, pale])
      instances(
        new T.BoxGeometry(0.05, 0.028, 0.03),
        material,
        22,
        (_, o) => {
          const a = random() * TAU;
          const r = 0.3 + random() * 0.44;
          o.position.set(Math.cos(a) * r, Math.sin(a) * r, domeHeight(r));
          o.rotation.z = a;
          o.scale.set(0.4 + random() * 1.4, 0.5 + random(), 0.5 + random());
        },
        planet,
      );
    const sweep = add(
      new T.Mesh(
        cap(0.99),
        new T.MeshBasicMaterial({
          map: colorTexture(T, track, sweepCanvas()),
          transparent: true,
          depthWrite: false,
        }),
      ),
      assembly,
      0,
      0,
      DOME.base + 0.014,
    );
    // Crosshair and range rings over the dome.
    const hair = unlit(0xffffff, 0.6);
    box(2.1, 0.006, 0.003, hair, assembly, 0, 0, 0.462);
    box(0.006, 2.1, 0.003, hair, assembly, 0, 0, 0.462);
    for (const radius of [0.37, 0.57])
      add(
        new T.Mesh(new T.TorusGeometry(radius, 0.004, 6, 120), hair),
        assembly,
        0,
        0,
        DOME.base + domeHeight(radius) + 0.03,
      );

    const hub = group(assembly, 0, 0, 0.4);
    disc(0.26, 0.06, 0, black, hub);
    ring(0.205, 0.235, 0.06, 0.016, white, hub);
    const collar = group(hub);
    spinners.push({ part: collar, speed: 0.5 });
    ring(0.15, 0.19, 0.06, 0.045, steel, collar);
    ticks(0.014, 0.04, white, 24, 0.17, 0.115, collar);
    for (let i = 0; i < 3; i++)
      ring(0.19, 0.222, 0.07, 0.03, dark, collar, (i / 3) * TAU, 0.7);
    disc(0.145, 0.1, 0.02, dark, hub);
    ring(0.085, 0.115, 0.115, 0.02, white, hub);
    disc(0.085, 0.13, 0.02, black, hub);
    const lens = gloss(0xa3193f, {
      emissive: linear(T, 0xa3193f),
      roughness: 0.08,
    });
    add(new T.Mesh(new T.SphereGeometry(0.062, 32, 24), lens), hub, 0, 0, 0.16);
    const halo = add(
      new T.Mesh(new T.RingGeometry(0.1, 0.108, 64), unlit(0xff5c85, 0.6)),
      hub,
      0,
      0,
      0.19,
    );

    const wedgeGeometry = new T.ExtrudeGeometry(
      new T.Shape([
        new T.Vector2(0, -0.13),
        new T.Vector2(0.092, 0.062),
        new T.Vector2(0, 0.03),
        new T.Vector2(-0.092, 0.062),
      ]),
      {
        depth: 0.05,
        bevelEnabled: true,
        bevelSize: 0.008,
        bevelThickness: 0.008,
        bevelSegments: 1,
      },
    );
    // Two points per tether, from the hub to the wedge.
    const tethers = new T.BufferGeometry();
    for (const name of ["position", "color"])
      tethers.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(OPERATORS * 6), 3),
      );
    const lines = new T.LineSegments(
      tethers,
      new T.LineBasicMaterial({ vertexColors: true }),
    );
    lines.frustumCulled = false;
    assembly.add(lines);

    // Floating pieces, highest of all: the name flag and one row per operator.
    const flag = group(world, unitX(112), unitY(303));
    extrude(
      new T.Shape([
        new T.Vector2(-0.833, 0.238),
        new T.Vector2(0.833, 0.238),
        new T.Vector2(0.655, -0.238),
        new T.Vector2(-0.833, -0.238),
      ]),
      -0.045,
      0.03,
      0.004,
      burgundy,
      flag,
    );
    picture(1.667, 0.476, colorTexture(T, track, tagCanvas()), flag);

    const pulseGeometry = new T.SphereGeometry(0.028, 12, 8);
    const signers = lamps.map((lamp, i): Signer => {
      const wedge = add(
        new T.Mesh(wedgeGeometry, gloss(0xa3193f, { emissiveIntensity: 0.35 })),
        assembly,
      );
      let covered = 0;
      let previous: Point | undefined;
      const path = (TRACES[i] ?? []).map(([px, py]) => {
        const x = unitX(px);
        const y = unitY(py);
        if (previous) covered += Math.hypot(x - previous[0], y - previous[1]);
        previous = [x, y];
        return { x, y, at: covered };
      });
      const pulse = unlit(0xa3193f);
      const pulses = Array.from({ length: PULSES }, () =>
        add(new T.Mesh(pulseGeometry, pulse)),
      );

      const [sheet, context] = canvas2d(520, 80);
      const texture = colorTexture(T, track, sheet);
      const row = group(world, unitX(405), unitY(311 + i * 20));
      box(1.3, 0.2, 0.025, white, row, 0, 0, -0.016);
      picture(1.3, 0.2, texture, row);
      return {
        wedge,
        lamp,
        path,
        pulses,
        pulse,
        row: { context, texture, group: row },
        offset: 0,
      };
    });

    const floating = [flag, ...signers.map((s) => s.row.group)];
    mergeStatic(
      T,
      world,
      new Set([
        world,
        ...floating,
        ...[...spinners, ...needles].map((s) => s.part),
      ]),
      new Set([white, pale, grey, dark, black, steel, burgundy, hair]),
    );

    scene.traverse((o) => {
      if (!(o instanceof T.Mesh || o instanceof T.LineSegments)) return;
      track(o.geometry);
      for (const material of [o.material].flat()) {
        track(material);
        if (o instanceof T.Mesh) {
          o.castShadow = !material.transparent;
          o.receiveShadow = true;
        }
      }
    });

    return {
      world,
      signers,
      spinners,
      needles,
      tethers,
      floating,
      sweep,
      lens,
      halo,
      blinkers,
      bars,
      blocks,
      terrain,
      dummy: new T.Object3D(),
      colour: {
        kept: linear(T, 0xa3193f),
        dropped: linear(T, 0xf7f7f9),
        faded: linear(T, 0x9a9fab),
        dark: linear(T, 0x2a2c33),
        idle: linear(T, 0xe6e7ea),
      },
      last: 0,
      drawn: -1,
    };
  },
  frame(s, f) {
    const t = f.reduced ? 0 : f.time;
    const step = Math.min(1, Math.max(0, t - s.last) * 3);
    s.last = t;
    const phase = t % CYCLE;
    // Without motion, show the case worth explaining: one value dropped.
    const out = f.reduced
      ? 2
      : phase > 5.5 && phase < 8
        ? Math.floor(t / CYCLE) % OPERATORS
        : -1;
    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.6));

    for (const { part, speed, period } of s.spinners)
      part.rotation.z = period
        ? (Math.floor(t / period) +
            ease(Math.min(1, ((t % period) / period) * 3))) *
          speed
        : t * speed;
    for (const { part, centre, swing } of s.needles)
      part.rotation.z = centre + Math.sin(t * 0.7 + centre * 3) * swing;

    const position = s.tethers.getAttribute("position");
    const tint = s.tethers.getAttribute("color");
    let kept = 0;
    s.signers.forEach((signer, i) => {
      const target = i === out ? DRIFT : Math.sin(t * 0.9 + i * 2.1) * 0.025;
      signer.offset = f.reduced
        ? target
        : signer.offset + (target - signer.offset) * step;
      const inside = Math.abs(signer.offset) < TOLERANCE;
      if (inside) kept++;
      const angle = t * (0.25 + 0.05 * i) + (i / OPERATORS) * TAU + 0.6;
      const radius = TRACK + signer.offset;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const { wedge, path } = signer;
      wedge.position.set(x, y, 0.31);
      wedge.rotation.z = angle - Math.PI / 2;
      const colour = inside ? s.colour.kept : s.colour.dropped;
      wedge.material.color.copy(colour);
      wedge.material.emissive.copy(colour);
      signer.lamp.color.copy(inside ? s.colour.kept : s.colour.dark);

      const line = inside ? s.colour.kept : s.colour.faded;
      position.setXYZ(i * 2, 0, 0, 0.58);
      position.setXYZ(i * 2 + 1, x, y, 0.34);
      tint.setXYZ(i * 2, line.r, line.g, line.b);
      tint.setXYZ(i * 2 + 1, line.r, line.g, line.b);

      // Signed values travel in along the operator's trace.
      signer.pulse.color.copy(line);
      const length = path.at(-1)?.at ?? 0;
      signer.pulses.forEach((dot, k) => {
        const share = (t * 0.32 + k / PULSES + i * 0.21) % 1;
        const along = share * length;
        const next = Math.max(
          1,
          path.findIndex((point) => point.at >= along),
        );
        const a = path[next - 1];
        const b = path[next];
        if (!a || !b) return;
        const part = (along - a.at) / (b.at - a.at);
        dot.position.set(
          a.x + (b.x - a.x) * part,
          a.y + (b.y - a.y) * part,
          PRINT + 0.025,
        );
        // Swells in mid flight and shrinks at both ends.
        dot.scale.setScalar(0.5 + Math.sin(Math.PI * share) * 0.6);
      });
    });
    position.needsUpdate = true;
    tint.needsUpdate = true;
    f.host.dataset.kept = String(kept);

    s.floating.forEach((part, i) => {
      part.position.z =
        0.65 + Math.sin(t * 1.1 + i * 0.9) * 0.025 + (1 - entered) * 1.2;
    });
    s.sweep.rotation.z = 0.8 - t * 1.1;
    const beat = Math.exp(-((t % 1.5) / 1.5) * 5);
    s.lens.emissiveIntensity = 0.3 + beat * 0.9;
    s.halo.scale.setScalar(1 + (1 - beat) * 0.8);
    s.halo.material.opacity = beat * 0.8;
    s.blinkers.forEach((material, i) => {
      const on = Math.sin(t * (1.6 + i * 0.4) + i * 2) > -0.2;
      material.color.copy(on ? s.colour.kept : s.colour.idle);
    });

    for (let i = 0; i < BARS; i++) {
      s.dummy.position.set((i - (BARS - 1) / 2) * 0.042, 0, 0.024);
      s.dummy.scale.y =
        0.18 +
        0.82 *
          Math.abs(Math.sin(t * 2.4 + i * 0.7) * Math.sin(i * 0.35 + t * 0.9));
      s.dummy.updateMatrix();
      s.bars.setMatrixAt(i, s.dummy.matrix);
    }
    s.bars.instanceMatrix.needsUpdate = true;
    const lit = Math.floor(t * 4) % (BLOCKS + 4);
    for (let i = 0; i < BLOCKS; i++)
      s.blocks.setColorAt(
        i,
        BLOCKS - 1 - i <= lit && i % 4 !== 3 ? s.colour.kept : s.colour.idle,
      );
    if (s.blocks.instanceColor) s.blocks.instanceColor.needsUpdate = true;
    s.terrain.offset.set(t * 0.015, Math.sin(t * 0.2) * 0.04);

    // Redrawing rows uploads textures, so it runs four times a second.
    if (t - s.drawn > 0.25) {
      s.drawn = t;
      const active = Math.floor(t / 1.5) % OPERATORS;
      s.signers.forEach(({ row, offset }, i) => {
        drawRow(row.context, i, offset / TOLERANCE, i === active);
        row.texture.needsUpdate = true;
      });
    }

    s.world.scale.setScalar(0.9 + entered * 0.1);
    s.world.rotation.y = Math.sin(t * 0.25) * 0.14 + f.pointer.x * 0.7;
    s.world.rotation.x = -0.32 + f.pointer.y * 0.35;
    s.world.rotation.z = Math.sin(t * 0.17) * 0.015;
  },
};
