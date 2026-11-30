// Where the fee goes: tokens fall from a market into the router and leave it for three
// stacks. Stack heights and the share of tokens each one receives follow the 50/30/20 split.
import type * as THREE from "three";
import { ease, type SceneDef } from "./mount";
import { contactShadow, edge, flat, lacquer, linear, texture } from "./scenes";

// Colours match the legend dots: burn, treasury, operators. `ink` prints the share.
const STACKS = [
  { x: -1.85, discs: 10, color: 0x9a0f33, ink: 0x9a0f33, share: "50%" },
  { x: 0, discs: 6, color: 0x3b3b42, ink: 0x3b3b42, share: "30%" },
  { x: 1.85, discs: 4, color: 0x8f8f98, ink: 0x66666f, share: "20%" },
] as const;
const FEE = 0xee9b12;
// Which stack each of ten tokens goes to: five, three and two of them.
const ROUTE = [0, 1, 0, 2, 0, 1, 0, 2, 0, 1] as const;

const BASE = -0.5;
const STEP = 0.15;
const SOURCE = 2.85;
const ROUTER = 1.75;
// Seconds for one token to travel the whole way.
const TRIP = 5;
// Parts of a trip: falling to the router, then inside it. The rest is the way out.
const FALL = 0.32;
const INSIDE = 0.1;
const EMBERS = 16;

const top = (discs: number) => BASE + discs * STEP;

type FeeState = {
  world: THREE.Group;
  router: THREE.Group;
  halo: THREE.Mesh;
  coins: THREE.InstancedMesh;
  stacks: THREE.InstancedMesh[];
  bases: THREE.Color[];
  fee: THREE.Color;
  glow: THREE.Color;
  paths: THREE.QuadraticBezierCurve3[];
  embers: THREE.InstancedMesh;
  operators: THREE.Mesh[];
  // Scratch objects, so a frame allocates nothing.
  matrix: THREE.Matrix4;
  color: THREE.Color;
  point: THREE.Vector3;
  size: THREE.Vector3;
  turn: THREE.Quaternion;
  euler: THREE.Euler;
};

function shareLabel(text: string, color: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("2D canvas is unavailable for the share labels");
  pen.font = "700 66px ui-monospace, monospace";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
  pen.fillText(text, 128, 50);
  return canvas;
}

export const feeScene: SceneDef<FeeState> = {
  aspect: 0.82,
  fill: true,
  camera: { position: [0, 3.5, 9], lookAt: [0, 0.98, 0] },
  build(T, scene, track) {
    const world = new T.Group();
    const dark = lacquer(T, track, 0x151517);
    const rim = edge(T, track, 0xd25a76, 0.9);

    // The market the fee comes from.
    const slab = track(new T.BoxGeometry(1.15, 0.16, 1.15));
    const source = new T.Mesh(slab, dark);
    source.position.y = SOURCE;
    source.add(new T.LineSegments(track(new T.EdgesGeometry(slab)), rim));
    world.add(source);

    const router = new T.Group();
    const puck = track(new T.CylinderGeometry(0.5, 0.5, 0.3, 6));
    router.add(
      new T.Mesh(puck, dark),
      new T.LineSegments(track(new T.EdgesGeometry(puck)), rim),
    );
    router.position.y = ROUTER;
    const halo = new T.Mesh(
      track(new T.TorusGeometry(0.72, 0.014, 8, 72)),
      flat(T, track, 0x9a0f33, 0.7),
    );
    halo.position.y = ROUTER;
    world.add(router, halo);

    const disc = track(new T.CylinderGeometry(0.56, 0.56, 0.11, 40));
    // White, so each disc shows its own instance colour.
    const enamel = lacquer(T, track, 0xffffff, { roughness: 0.34 });
    const paths: THREE.QuadraticBezierCurve3[] = [];
    const stacks = STACKS.map(({ x, discs, color, ink, share }) => {
      const stack = track(new T.InstancedMesh(disc, enamel, discs));
      stack.position.x = x;
      const shadow = contactShadow(T, track, 1.9, BASE - 0.09);
      shadow.position.x = x;

      const path = new T.QuadraticBezierCurve3(
        new T.Vector3(0, ROUTER - 0.2, 0),
        new T.Vector3(x, ROUTER - 0.15, 0),
        new T.Vector3(x, top(discs) + 0.05, 0),
      );
      paths.push(path);
      const channel = new T.Mesh(
        track(new T.TubeGeometry(path, 48, 0.012, 6)),
        flat(T, track, color, 0.35),
      );

      const print = texture(T, track, shareLabel(share, ink));
      print.colorSpace = T.SRGBColorSpace;
      const label = new T.Sprite(
        track(
          new T.SpriteMaterial({
            map: print,
            transparent: true,
            depthWrite: false,
            toneMapped: false,
          }),
        ),
      );
      label.position.set(x, BASE - 0.46, 0.5);
      label.scale.set(1.1, 0.41, 1);

      world.add(shadow, stack, channel, label);
      return stack;
    });

    const coins = track(
      new T.InstancedMesh(
        track(new T.CylinderGeometry(0.15, 0.15, 0.055, 24)),
        flat(T, track, 0xffffff),
        ROUTE.length,
      ),
    );
    // Burned tokens leave the first stack as embers.
    const embers = track(
      new T.InstancedMesh(
        track(new T.OctahedronGeometry(0.05)),
        flat(T, track, 0xe0486b, 0.85),
        EMBERS,
      ),
    );
    // Their bounds change every frame.
    coins.frustumCulled = false;
    embers.frustumCulled = false;

    // Three operators circle their share.
    const bead = track(new T.SphereGeometry(0.1, 20, 20));
    const operators = [0, 1, 2].map(() => {
      const mesh = new T.Mesh(bead, dark);
      world.add(mesh);
      return mesh;
    });

    world.add(coins, embers);
    scene.add(world);

    return {
      world,
      router,
      halo,
      coins,
      stacks,
      bases: STACKS.map(({ color }) => linear(T, color)),
      fee: linear(T, FEE),
      glow: linear(T, 0xf6c3cf),
      paths,
      embers,
      operators,
      matrix: new T.Matrix4(),
      color: new T.Color(),
      point: new T.Vector3(),
      size: new T.Vector3(),
      turn: new T.Quaternion(),
      euler: new T.Euler(),
    };
  },
  frame(s, f) {
    // A still frame with tokens spread along both legs of the way.
    const t = f.reduced ? 2.35 : f.time;
    const arrived = STACKS.map(() => Number.POSITIVE_INFINITY);
    let routing = 0;

    ROUTE.forEach((to, i) => {
      const phase = (t / TRIP + i / ROUTE.length) % 1;
      const path = s.paths[to];
      const base = s.bases[to];
      if (!path || !base) return;
      // Seconds since this token last landed.
      arrived[to] = Math.min(arrived[to] ?? 0, phase * TRIP);

      let scale = 1;
      if (phase < FALL) {
        const p = phase / FALL;
        s.point.set(0, SOURCE - 0.15 - (SOURCE - ROUTER - 0.3) * p * p, 0);
        scale = Math.min(1, p * 4);
        s.color.copy(s.fee);
      } else if (phase < FALL + INSIDE) {
        scale = 0;
        routing = Math.max(
          routing,
          Math.sin(((phase - FALL) / INSIDE) * Math.PI),
        );
      } else {
        const p = (phase - FALL - INSIDE) / (1 - FALL - INSIDE);
        path.getPoint(p, s.point);
        scale = Math.min(1, p * 6, (1 - p) * 10);
        s.color.copy(base);
      }
      s.euler.set(t * 3 + i, 0, t * 1.7 + i);
      s.turn.setFromEuler(s.euler);
      s.size.setScalar(scale);
      s.coins.setMatrixAt(i, s.matrix.compose(s.point, s.turn, s.size));
      s.coins.setColorAt(i, s.color);
    });
    s.coins.instanceMatrix.needsUpdate = true;
    if (s.coins.instanceColor) s.coins.instanceColor.needsUpdate = true;

    s.stacks.forEach((stack, n) => {
      const count = STACKS[n]?.discs ?? 0;
      const base = s.bases[n];
      if (!base) return;
      for (let i = 0; i < count; i++) {
        // A landing token sends a flash down its stack.
        const since = (arrived[n] ?? 0) - (count - 1 - i) * 0.05;
        const flash = since < 0 ? 0 : Math.exp(-since * 7);
        const swell = 1 + flash * 0.08;
        s.matrix
          .makeScale(swell, 1, swell)
          .setPosition(0, BASE + i * STEP + 0.05, 0);
        stack.setMatrixAt(i, s.matrix);
        stack.setColorAt(i, s.color.copy(base).lerp(s.glow, flash * 0.45));
      }
      stack.instanceMatrix.needsUpdate = true;
      if (stack.instanceColor) stack.instanceColor.needsUpdate = true;
    });

    const [burn, , paid] = STACKS;
    for (let i = 0; i < EMBERS; i++) {
      const rise = (t * 0.45 + i / EMBERS) % 1;
      const angle = i * 2.4 + rise * 3;
      const radius = 0.15 + (i % 4) * 0.1;
      s.point.set(
        burn.x + Math.cos(angle) * radius,
        top(burn.discs) + rise * 0.85,
        Math.sin(angle) * radius,
      );
      s.euler.set(rise * 6, angle, 0);
      s.turn.setFromEuler(s.euler);
      s.size.setScalar((1 - rise) * Math.min(1, rise * 5));
      s.embers.setMatrixAt(i, s.matrix.compose(s.point, s.turn, s.size));
    }
    s.embers.instanceMatrix.needsUpdate = true;

    s.operators.forEach((mesh, i) => {
      const angle = t * 0.9 + (i * Math.PI * 2) / 3;
      mesh.position.set(
        paid.x + Math.cos(angle) * 0.72,
        top(paid.discs) - 0.12 + Math.sin(t * 2 + i * 2) * 0.06,
        Math.sin(angle) * 0.72,
      );
    });

    s.router.rotation.y = t * 0.5;
    s.router.scale.setScalar(1 + routing * 0.09);
    s.halo.rotation.x = Math.PI / 2 + Math.sin(t * 0.7) * 0.22;
    s.halo.rotation.y = Math.cos(t * 0.5) * 0.22;

    const entered = f.reduced ? 1 : ease(Math.min(1, t / 1.2));
    s.world.scale.setScalar(0.88 + entered * 0.12);
    s.world.rotation.y =
      Math.sin(t * 0.22) * 0.16 + f.pointer.x * 0.7 + (1 - entered) * -0.5;
    s.world.rotation.x = f.pointer.y * 0.2;
  },
};
