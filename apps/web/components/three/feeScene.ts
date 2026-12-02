// Where the fee goes: tokens fall from a market into the router and leave it for three
// coin stacks. Stack heights and the share of tokens each one receives follow the 50/30/20
// split. Built on the same dark hex table, coins and lighting as the pools scene.
import type * as THREE from "three";
import { ease, type SceneDef } from "./mount";
import {
  COIN_H,
  coinTable,
  edge,
  flat,
  lacquer,
  linear,
  STACK_STEP,
  texture,
} from "./scenes";

// Colours match the legend dots: burn, treasury, operators. `ink` prints the share on the
// dark table, so it is a lighter tone of the stack colour.
const STACKS = [
  { x: -1.75, coins: 10, color: 0x9a0f33, ink: 0xff7b96, share: "50%" },
  { x: 0, coins: 6, color: 0x4b4b53, ink: 0xe4e4e9, share: "30%" },
  { x: 1.75, coins: 4, color: 0xd0d0d6, ink: 0xb4b4bd, share: "20%" },
] as const;
const FEE = 0xee9b12;
// Which stack each of ten tokens goes to: five, three and two of them.
const ROUTE = [0, 1, 0, 2, 0, 1, 0, 2, 0, 1] as const;

// The pool coin is 0.95 wide; three stacks side by side need a slimmer one.
const STACK_WIDTH = 0.62;
const FALLING = 0.32;
const SOURCE = 3.85;
const ROUTER = 2.6;
// Seconds for one token to travel the whole way.
const TRIP = 5;
// Parts of a trip: falling to the router, then inside it. The rest is the way out.
const FALL = 0.32;
const INSIDE = 0.1;
const EMBERS = 16;

const top = (coins: number) => coins * STACK_STEP + COIN_H;

type FeeState = {
  world: THREE.Group;
  router: THREE.Group;
  halo: THREE.Mesh;
  coins: THREE.InstancedMesh;
  stacks: THREE.InstancedMesh[];
  table: THREE.MeshPhysicalMaterial;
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
  camera: { position: [0, 3.4, 11.2], lookAt: [0, 1.7, 0] },
  build(T, scene, track, key) {
    const {
      group: world,
      coin,
      yes,
      base: table,
      faces,
    } = coinTable(T, scene, track, key);
    // The YES and NO engravings belong to the pools; here they would sit on the table.
    for (const face of faces) face.visible = false;

    const dark = lacquer(T, track, 0x151517);
    const rim = edge(T, track, 0xd25a76, 0.9);

    // The market the fee comes from.
    const slab = track(new T.BoxGeometry(1.15, 0.16, 1.15));
    const source = new T.Mesh(slab, dark);
    source.position.y = SOURCE;
    source.add(new T.LineSegments(track(new T.EdgesGeometry(slab)), rim));
    source.castShadow = true;
    world.add(source);

    const router = new T.Group();
    const puck = track(new T.CylinderGeometry(0.5, 0.5, 0.3, 6));
    const puckMesh = new T.Mesh(puck, dark);
    puckMesh.castShadow = true;
    router.add(
      puckMesh,
      new T.LineSegments(track(new T.EdgesGeometry(puck)), rim),
    );
    router.position.y = ROUTER;
    const halo = new T.Mesh(
      track(new T.TorusGeometry(0.72, 0.014, 8, 72)),
      flat(T, track, 0x9a0f33, 0.7),
    );
    halo.position.y = ROUTER;
    world.add(router, halo);

    // The pool's burgundy coin, left white so each instance shows its own colour.
    const metal = track(yes.clone());
    metal.color.set(0xffffff);
    metal.emissive.set(0x000000);
    metal.emissiveIntensity = 0;
    metal.envMap = scene.environment;

    const paths: THREE.QuadraticBezierCurve3[] = [];
    const stacks = STACKS.map(({ x, coins, color, ink, share }) => {
      const stack = track(new T.InstancedMesh(coin, metal, coins));
      stack.position.x = x;
      stack.castShadow = stack.receiveShadow = true;

      const path = new T.QuadraticBezierCurve3(
        new T.Vector3(0, ROUTER - 0.2, 0),
        new T.Vector3(x, ROUTER - 0.15, 0),
        new T.Vector3(x, top(coins) + 0.15, 0),
      );
      paths.push(path);
      const channel = new T.Mesh(
        track(new T.TubeGeometry(path, 48, 0.012, 6)),
        flat(T, track, color === 0xd0d0d6 ? 0x8f8f98 : color, 0.55),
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
      label.position.set(x, 0.22, 1.55);
      label.scale.set(1.1, 0.41, 1);

      world.add(stack, channel, label);
      return stack;
    });

    const tokens = track(new T.InstancedMesh(coin, metal, ROUTE.length));
    // Burned tokens leave the first stack as embers.
    const embers = track(
      new T.InstancedMesh(
        track(new T.OctahedronGeometry(0.05)),
        flat(T, track, 0xe0486b, 0.85),
        EMBERS,
      ),
    );
    // Their bounds change every frame.
    tokens.frustumCulled = false;
    embers.frustumCulled = false;

    // Three operators circle their share.
    const bead = track(new T.SphereGeometry(0.1, 20, 20));
    const operators = [0, 1, 2].map(() => {
      const mesh = new T.Mesh(bead, dark);
      mesh.castShadow = true;
      world.add(mesh);
      return mesh;
    });

    world.add(tokens, embers);

    return {
      world,
      router,
      halo,
      coins: tokens,
      stacks,
      table,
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
        s.point.set(0, SOURCE - 0.2 - (SOURCE - ROUTER - 0.35) * p * p, 0);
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
      s.size.setScalar(scale * FALLING);
      s.coins.setMatrixAt(i, s.matrix.compose(s.point, s.turn, s.size));
      s.coins.setColorAt(i, s.color);
    });
    s.coins.instanceMatrix.needsUpdate = true;
    if (s.coins.instanceColor) s.coins.instanceColor.needsUpdate = true;

    s.stacks.forEach((stack, n) => {
      const count = STACKS[n]?.coins ?? 0;
      const base = s.bases[n];
      if (!base) return;
      for (let i = 0; i < count; i++) {
        // A landing token sends a flash down its stack.
        const since = (arrived[n] ?? 0) - (count - 1 - i) * 0.05;
        const flash = since < 0 ? 0 : Math.exp(-since * 7);
        const swell = STACK_WIDTH * (1 + flash * 0.08);
        s.matrix.makeScale(swell, 1, swell).setPosition(0, i * STACK_STEP, 0);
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
      const radius = 0.12 + (i % 4) * 0.08;
      s.point.set(
        burn.x + Math.cos(angle) * radius,
        top(burn.coins) + rise * 0.85,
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
        paid.x + Math.cos(angle) * 0.78,
        top(paid.coins) - 0.05 + Math.sin(t * 2 + i * 2) * 0.06,
        Math.sin(angle) * 0.78,
      );
    });

    s.router.rotation.y = t * 0.5;
    s.router.scale.setScalar(1 + routing * 0.09);
    s.halo.rotation.x = Math.PI / 2 + Math.sin(t * 0.7) * 0.22;
    s.halo.rotation.y = Math.cos(t * 0.5) * 0.22;
    // The burgundy glow under the burn stack beats with the router, as under the YES pool.
    s.table.emissiveIntensity = 0.45 + routing * 0.35;

    const entered = f.reduced ? 1 : ease(Math.min(1, t / 1.2));
    s.world.scale.setScalar(0.88 + entered * 0.12);
    s.world.rotation.y =
      0.3 +
      Math.sin(t * 0.22) * 0.12 +
      f.pointer.x * 0.5 +
      (1 - entered) * -0.5;
    s.world.rotation.x = f.pointer.y * 0.12;
  },
};
