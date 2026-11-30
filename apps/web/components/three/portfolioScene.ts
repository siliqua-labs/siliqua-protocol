// Wafer ledger: an iridescent wafer of dies. A few stand up as towers, as positions would,
// while a slow wave runs through the rest. After
// docs/references/siliqua-portfolio-hero-v2.html. It shows no wallet data.
import type * as THREE from "three";
import { ease, type SceneDef } from "./mount";
import { contactShadow, flat, linear } from "./scenes";

const PITCH = 0.34;
const RADIUS = 1.76;
// Burgundy and graphite stand for YES and NO.
const YES = 0xa3123a;
const NO = 0x3b3b42;
const IDLE = 0xd9ccd0;

type Die = { x: number; z: number; distance: number; claimed: boolean };

type PortfolioState = {
  world: THREE.Group;
  dies: Die[];
  towers: THREE.InstancedMesh;
  // Scratch objects, so a frame allocates nothing.
  matrix: THREE.Matrix4;
};

// The grid positions that fit on the wafer. Every seventeenth one holds a tower.
function layout(): Die[] {
  const dies: Die[] = [];
  for (let i = -6; i <= 6; i++)
    for (let j = -6; j <= 6; j++) {
      const x = i * PITCH;
      const z = j * PITCH;
      const distance = Math.hypot(x, z);
      if (distance < RADIUS)
        dies.push({ x, z, distance, claimed: (dies.length * 37) % 17 === 0 });
    }
  return dies;
}

export const portfolioScene: SceneDef<PortfolioState> = {
  aspect: 0.72,
  fill: true,
  room: true,
  camera: { position: [0, 3.6, 5.2], lookAt: [0, -0.05, 0] },
  build(T, scene, track) {
    // At full strength the room washes the wafer out against the white page.
    scene.environmentIntensity = 0.6;
    const world = new T.Group();
    world.add(contactShadow(T, track, 5.4, -0.3));

    world.add(
      new T.Mesh(
        track(new T.CylinderGeometry(2, 2, 0.08, 128)),
        track(
          new T.MeshPhysicalMaterial({
            color: linear(T, 0xa88f97),
            metalness: 0.85,
            roughness: 0.18,
            clearcoat: 1,
            clearcoatRoughness: 0.08,
            iridescence: 1,
            iridescenceIOR: 1.4,
            iridescenceThicknessMinimum: 180,
            iridescenceThicknessMaximum: 520,
          }),
        ),
      ),
    );
    const rim = new T.Mesh(
      track(new T.RingGeometry(1.93, 1.99, 128)),
      flat(T, track, 0x6d001a, 0.85),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.042;
    world.add(rim);

    const dies = layout();
    const towers = track(
      new T.InstancedMesh(
        track(new T.BoxGeometry(0.27, 0.03, 0.27)),
        // White, so each die shows its own instance colour.
        track(
          new T.MeshPhysicalMaterial({
            roughness: 0.2,
            metalness: 0.15,
            clearcoat: 1,
          }),
        ),
        dies.length,
      ),
    );
    let claimed = 0;
    dies.forEach((die, k) => {
      const color = die.claimed ? (claimed++ % 2 ? NO : YES) : IDLE;
      towers.setColorAt(k, linear(T, color));
    });
    // The towers change height every frame.
    towers.frustumCulled = false;
    world.add(towers);
    scene.add(world);

    return { world, dies, towers, matrix: new T.Matrix4() };
  },
  frame(s, f) {
    const t = f.reduced ? 0 : f.time;
    s.dies.forEach((die, k) => {
      const wave = 0.5 + 0.5 * Math.sin(die.distance * 3.2 - t * 1.4);
      const height = die.claimed
        ? 3 + 9 * (0.5 + 0.5 * Math.cos(t * 0.7 + k * 0.9)) ** 2
        : 1 + wave * 0.9;
      s.matrix
        .makeScale(1, height, 1)
        .setPosition(die.x, 0.04 + 0.015 * height, die.z);
      s.towers.setMatrixAt(k, s.matrix);
    });
    s.towers.instanceMatrix.needsUpdate = true;

    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.2));
    s.world.scale.setScalar(0.88 + entered * 0.12);
    s.world.rotation.y = -0.5 + t * 0.1 + f.pointer.x * 0.8;
    s.world.rotation.x = f.pointer.y * 0.3;
  },
};
