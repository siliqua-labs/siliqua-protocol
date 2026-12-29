// The Exagium balance: the paid price on the left pan, GRI on the right. The higher price is the
// heavier pan, and each pan holds coins in proportion to its price. Lit like a product shot.
import type * as THREE from "three";
import type { SceneDef, Three, Track } from "./mount";

export type Weighing = {
  label: string;
  // "offer" when the left pan is a price asked, not yet paid.
  side?: "offer";
  paid: string;
  gri: string;
  // Basis points of the paid price above (+) or below (-) GRI.
  vsGriBps: number;
};

const ARM = 2.05;
const PIVOT = 1.55;
const DROP = 1.55;
const FLOOR = -1.35;
const MAX_TILT = 0.2;
// A price this far from GRI, or further, tips the beam all the way.
const FULL_BPS = 3000;
const COINS = 18;

export const tiltOf = (vsGriBps: number) =>
  Math.max(-1, Math.min(1, vsGriBps / FULL_BPS)) * MAX_TILT;

type State = {
  world: THREE.Group;
  beam: THREE.Group;
  pans: [THREE.Group, THREE.Group];
  target: number;
  started: number | null;
};

export function metal(T: Three, track: Track, hex: number, roughness: number) {
  return track(
    new T.MeshPhysicalMaterial({
      color: new T.Color(hex).convertSRGBToLinear(),
      metalness: 0.85,
      roughness,
      clearcoat: 0.6,
    }),
  );
}

function label(T: Three, track: Track, name: string, value: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 160;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("2D canvas is unavailable for the price labels");
  pen.textAlign = "center";
  pen.fillStyle = "#111111";
  pen.font = "600 84px Georgia, serif";
  pen.fillText(value, 192, 86);
  pen.fillStyle = "#666666";
  pen.font = "500 34px ui-monospace, monospace";
  pen.fillText(name, 192, 140);
  const map = track(new T.CanvasTexture(canvas));
  map.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(
    track(new T.SpriteMaterial({ map, transparent: true, toneMapped: false })),
  );
  sprite.scale.set(1.45, 0.6, 1);
  return sprite;
}

export function weighScene(weighing: Weighing | null): SceneDef<State> {
  return {
    aspect: 0.74,
    room: true,
    camera: { position: [0, 2.1, 9.6], lookAt: [0, 0.22, 0] },
    build(T, scene, track, key) {
      const world = new T.Group();
      scene.add(world);
      key.castShadow = true;

      const wine = metal(T, track, 0x8a0524, 0.24);
      const steel = metal(T, track, 0x2a2a2e, 0.3);
      const silver = metal(T, track, 0xd9d9de, 0.22);

      const add = (parent: THREE.Object3D, mesh: THREE.Mesh) => {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
      };
      const cylinder = (
        top: number,
        bottom: number,
        height: number,
        material: THREE.Material,
      ) =>
        new T.Mesh(
          track(new T.CylinderGeometry(top, bottom, height, 48)),
          material,
        );
      const ring = (radius: number, tube: number, material: THREE.Material) => {
        const mesh = new T.Mesh(
          track(new T.TorusGeometry(radius, tube, 12, 72)),
          material,
        );
        mesh.rotation.x = Math.PI / 2;
        return mesh;
      };

      add(world, cylinder(0.95, 1.05, 0.16, steel)).position.y = FLOOR + 0.08;
      add(world, cylinder(0.55, 0.7, 0.14, steel)).position.y = FLOOR + 0.23;
      add(world, ring(0.98, 0.022, wine)).position.y = FLOOR + 0.16;
      add(world, cylinder(0.075, 0.13, PIVOT - FLOOR - 0.3, steel)).position.y =
        (PIVOT + FLOOR + 0.3) / 2;
      add(
        world,
        new T.Mesh(track(new T.ConeGeometry(0.09, 0.36, 24)), silver),
      ).position.y = PIVOT + 0.34;

      const beam = new T.Group();
      beam.position.y = PIVOT;
      world.add(beam);
      const bar = add(beam, cylinder(0.055, 0.055, ARM * 2, silver));
      bar.rotation.z = Math.PI / 2;
      for (const side of [-1, 1])
        add(
          beam,
          new T.Mesh(track(new T.SphereGeometry(0.1, 32, 24)), wine),
        ).position.x = side * ARM;
      add(
        world,
        new T.Mesh(track(new T.SphereGeometry(0.19, 40, 32)), wine),
      ).position.y = PIVOT;

      // A shallow bowl, turned from its profile.
      const bowl = track(
        new T.LatheGeometry(
          [
            new T.Vector2(0, -0.2),
            new T.Vector2(0.35, -0.17),
            new T.Vector2(0.62, -0.08),
            new T.Vector2(0.78, 0.04),
          ],
          72,
        ),
      );
      const inside = metal(T, track, 0x8a0524, 0.24);
      inside.side = T.DoubleSide;
      const coin = track(new T.CylinderGeometry(0.22, 0.22, 0.07, 40));

      const paid = Number(weighing?.paid ?? 0);
      const gri = Number(weighing?.gri ?? 0);
      const most = Math.max(paid, gri);

      const pans = (
        [
          [
            weighing?.side === "offer" ? "OFFER USDG/H" : "PAID USDG/H",
            weighing?.paid,
            paid,
          ],
          ["GRI USD/H", weighing?.gri, gri],
        ] as const
      ).map(([name, value, amount]) => {
        const pan = new T.Group();
        world.add(pan);
        const dish = add(pan, new T.Mesh(bowl, inside));
        dish.position.y = -DROP;
        add(pan, ring(0.78, 0.028, silver)).position.y = -DROP + 0.04;
        for (let i = 0; i < 3; i++) {
          const angle = (i * Math.PI * 2) / 3 + Math.PI / 2;
          const end = new T.Vector3(
            Math.cos(angle) * 0.76,
            -DROP + 0.04,
            Math.sin(angle) * 0.76,
          );
          const chain = add(pan, cylinder(0.012, 0.012, end.length(), silver));
          chain.position.copy(end).multiplyScalar(0.5);
          chain.quaternion.setFromUnitVectors(
            new T.Vector3(0, 1, 0),
            end.clone().normalize().negate(),
          );
        }
        // Three small stacks, filled in turn.
        const count =
          most === 0 ? 0 : Math.max(1, Math.round((COINS * amount) / most));
        for (let i = 0; i < count; i++) {
          const angle = ((i % 3) * Math.PI * 2) / 3;
          const piece = add(
            pan,
            new T.Mesh(coin, Math.floor(i / 3) % 3 === 2 ? wine : silver),
          );
          piece.position.set(
            Math.cos(angle) * 0.25,
            -DROP - 0.1 + Math.floor(i / 3) * 0.078,
            Math.sin(angle) * 0.25,
          );
        }
        const text = label(T, track, name, value ?? "–");
        text.position.set(0, -DROP - 0.62, 0.5);
        pan.add(text);
        return pan;
      }) as [THREE.Group, THREE.Group];

      const floor = new T.Mesh(
        track(new T.PlaneGeometry(12, 12)),
        track(new T.ShadowMaterial({ opacity: 0.12 })),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = FLOOR;
      floor.receiveShadow = true;
      world.add(floor);

      return {
        world,
        beam,
        pans,
        target: tiltOf(weighing?.vsGriBps ?? 0),
        started: null,
      };
    },
    frame(s, f) {
      s.started ??= f.time;
      const t = f.time - s.started;
      // The beam swings and settles, as a real balance does.
      const tilt = f.reduced
        ? s.target
        : s.target * (1 - Math.exp(-1.6 * t) * Math.cos(4.2 * t));
      s.beam.rotation.z = tilt;
      s.pans.forEach((pan, i) => {
        const side = i === 0 ? -1 : 1;
        pan.position.set(
          side * ARM * Math.cos(tilt),
          PIVOT + side * ARM * Math.sin(tilt),
          0,
        );
      });
      s.world.rotation.y = f.reduced
        ? -0.18
        : -0.18 + Math.sin(f.time * 0.35) * 0.1 + f.pointer.x * 0.7;
    },
  };
}
