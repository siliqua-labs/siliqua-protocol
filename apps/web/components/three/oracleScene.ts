// Glass tolerance shell: the chrome core is the median, the shell around it the tolerance,
// and three tilted orbits are the operators, each carrying one value. After
// docs/references/siliqua-oracle-hero-v2.html. The drift is generated, never report data.
import type * as THREE from "three";
import { ease, type SceneDef } from "./mount";
import { contactShadow, flat, linear } from "./scenes";

const ORBIT = 1.5;
// How far a value may sit from its orbit and still be inside the shell.
const TOLERANCE = 0.2;
const DRIFT = 0.5;
// One tilt per operator.
const TILTS: [number, number, number][] = [
  [1.25, 0, 0.35],
  [0.3, 0, -1],
  [-0.7, 0.9, 0.2],
];
// Burgundy is kept and amber dropped, as in the methodology schematic.
const KEPT = 0xa3123a;
const DROPPED = 0xf59b0c;
const FADED = 0xc9c9cf;
// Every 9 seconds one operator is pushed out of the shell for a while.
const CYCLE = 9;

type Signer = {
  offset: number;
  tilt: THREE.Euler;
  bead: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  // Runs from the core to the value.
  tether: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
};

type OracleState = {
  world: THREE.Group;
  signers: Signer[];
  kept: THREE.Color;
  dropped: THREE.Color;
  faded: THREE.Color;
  // Scratch vectors, so a frame allocates nothing.
  along: THREE.Vector3;
  up: THREE.Vector3;
  last: number;
};

export const oracleScene: SceneDef<OracleState> = {
  aspect: 0.78,
  fill: true,
  room: true,
  camera: { position: [0, 0.9, 7.9], lookAt: [0, -0.2, 0] },
  build(T, scene, track) {
    const world = new T.Group();
    world.add(contactShadow(T, track, 2.9, -1.88));

    world.add(
      new T.Mesh(
        track(new T.SphereGeometry(0.32, 64, 64)),
        track(
          new T.MeshPhysicalMaterial({
            color: linear(T, 0x17090d),
            metalness: 1,
            roughness: 0.07,
            clearcoat: 1,
          }),
        ),
      ),
    );

    const shellGeometry = track(
      new T.SphereGeometry(ORBIT + TOLERANCE, 64, 48),
    );
    const inner = flat(T, track, 0x9a0f33, 0.05);
    inner.side = T.BackSide;
    world.add(
      new T.Mesh(
        shellGeometry,
        track(
          new T.MeshPhysicalMaterial({
            color: linear(T, 0xffdbe4),
            roughness: 0.04,
            clearcoat: 1,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
          }),
        ),
      ),
      new T.Mesh(shellGeometry, inner),
    );

    const orbitGeometry = track(new T.TorusGeometry(ORBIT, 0.007, 8, 180));
    const orbitMaterial = flat(T, track, 0x3d1a24, 0.45);
    const beadGeometry = track(new T.SphereGeometry(0.11, 32, 32));
    const tetherGeometry = track(new T.CylinderGeometry(0.011, 0.011, 1, 8));
    const signers = TILTS.map((angles) => {
      const tilt = new T.Euler(...angles);
      const orbit = new T.Mesh(orbitGeometry, orbitMaterial);
      orbit.rotation.copy(tilt);
      const bead = new T.Mesh(
        beadGeometry,
        track(
          new T.MeshPhysicalMaterial({
            roughness: 0.15,
            clearcoat: 1,
            emissiveIntensity: 0.35,
          }),
        ),
      );
      const tether = new T.Mesh(tetherGeometry, flat(T, track, KEPT, 0.75));
      world.add(orbit, bead, tether);
      return { offset: 0, tilt, bead, tether };
    });
    scene.add(world);

    return {
      world,
      signers,
      kept: linear(T, KEPT),
      dropped: linear(T, DROPPED),
      faded: linear(T, FADED),
      along: new T.Vector3(),
      up: new T.Vector3(0, 1, 0),
      last: 0,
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
        ? Math.floor(t / CYCLE) % TILTS.length
        : -1;

    let kept = 0;
    s.signers.forEach((signer, i) => {
      const target = i === out ? DRIFT : Math.sin(t * 0.9 + i * 2.1) * 0.1;
      signer.offset = f.reduced
        ? target
        : signer.offset + (target - signer.offset) * step;
      const inside = Math.abs(signer.offset) < TOLERANCE;
      if (inside) kept++;
      const color = inside ? s.kept : s.dropped;
      const angle = t * (0.35 + 0.08 * i) + i * 2.1;
      const radius = ORBIT + signer.offset;
      signer.bead.position
        .set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
        .applyEuler(signer.tilt);
      signer.bead.material.color.copy(color);
      signer.bead.material.emissive.copy(color);
      signer.bead.scale.setScalar(inside ? 1 : 0.85);

      // The tether is a unit rod stretched from the core to the value.
      signer.tether.position.copy(signer.bead.position).multiplyScalar(0.5);
      signer.tether.scale.set(1, signer.bead.position.length(), 1);
      signer.tether.quaternion.setFromUnitVectors(
        s.up,
        s.along.copy(signer.bead.position).normalize(),
      );
      signer.tether.material.color.copy(inside ? s.kept : s.faded);
      signer.tether.material.opacity = inside ? 0.75 : 0.45;
    });
    f.host.dataset.kept = String(kept);

    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.2));
    s.world.scale.setScalar(0.88 + entered * 0.12);
    s.world.rotation.y = t * 0.08 + f.pointer.x * 0.8;
    s.world.rotation.x = f.pointer.y * 0.3;
  },
};
