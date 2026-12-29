// Uncia: your computer, the rented GPU holding the model, and the SSH tunnel between them.
// Prompts travel out and answers come back; nothing else touches the tunnel.
import type * as THREE from "three";
import { ease, type SceneDef, type Three, type Track } from "./mount";
import { canvas2d, colorTexture, linear } from "./scenes";
import { metal } from "./weighScene";

const FLOOR = -1.45;
const BEADS = 4;
const LAYERS = 5;
// Seconds a prompt or an answer needs from one end to the other.
const TRIP = 6;

type State = {
  world: THREE.Group;
  fans: THREE.Group[];
  model: THREE.Group;
  layers: THREE.MeshPhysicalMaterial[];
  beads: { mesh: THREE.Mesh; out: boolean; start: number }[];
  tunnel: THREE.CatmullRomCurve3;
};

function screenCanvas() {
  const [canvas, pen] = canvas2d(768, 480);
  pen.fillStyle = "#0b0c10";
  pen.fillRect(0, 0, 768, 480);
  pen.font = "600 44px ui-monospace, monospace";
  pen.fillStyle = "#ff5c85";
  pen.fillText("127.0.0.1:8000", 48, 88);
  const lines: [colour: string, x: number, width: number][] = [
    ["#ffffff", 48, 430],
    ["#8f8f98", 48, 610],
    ["#8f8f98", 48, 520],
    ["#ffffff", 48, 340],
    ["#8f8f98", 48, 570],
  ];
  lines.forEach(([colour, x, width], i) => {
    pen.fillStyle = colour;
    pen.fillRect(x, 150 + i * 58, width, 18);
  });
  return canvas;
}

function keysCanvas() {
  const [canvas, pen] = canvas2d(768, 320);
  pen.fillStyle = "#1a1a1e";
  for (let row = 0; row < 5; row++)
    for (let key = 0; key < 13; key++)
      pen.fillRect(8 + key * 58, 8 + row * 62, 48, 50);
  return canvas;
}

function caption(T: Three, track: Track, value: string) {
  const [canvas, pen] = canvas2d(640, 80);
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = "#444444";
  pen.font = "600 40px ui-monospace, monospace";
  pen.fillText(value, 320, 40);
  const sprite = new T.Sprite(
    track(
      new T.SpriteMaterial({
        map: colorTexture(T, track, canvas),
        transparent: true,
        toneMapped: false,
        // The captions sit lower than the floor, which would hide them.
        depthTest: false,
      }),
    ),
  );
  sprite.scale.set(3, 0.375, 1);
  return sprite;
}

export const unciaScene: SceneDef<State> = {
  aspect: 0.74,
  room: true,
  camera: { position: [0, 1.7, 9.9], lookAt: [0, 0.2, 0] },
  build(T, scene, track, key) {
    const world = new T.Group();
    scene.add(world);
    key.castShadow = true;

    const wine = metal(T, track, 0x8a0524, 0.24);
    const steel = metal(T, track, 0x2a2a2e, 0.3);
    const dark = metal(T, track, 0x101013, 0.45);
    const silver = metal(T, track, 0xd9d9de, 0.22);

    const add = <M extends THREE.Object3D>(
      parent: THREE.Object3D,
      object: M,
      x = 0,
      y = 0,
      z = 0,
    ) => {
      object.position.set(x, y, z);
      if (object instanceof T.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
      parent.add(object);
      return object;
    };
    // A plate with rounded corners, facing the viewer and centred on its own middle.
    const plate = (
      w: number,
      h: number,
      depth: number,
      r: number,
      material: THREE.Material,
    ) => {
      const s = new T.Shape();
      const [x, y] = [w / 2 - r, h / 2 - r];
      s.absarc(x, y, r, 0, Math.PI / 2, false);
      s.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
      s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
      s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2, false);
      const bevel = Math.min(0.015, depth / 4);
      const geometry = new T.ExtrudeGeometry(s, {
        depth: depth - bevel * 2,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 3,
        curveSegments: 12,
      });
      geometry.center();
      return new T.Mesh(track(geometry), material);
    };
    const picture = (w: number, h: number, canvas: HTMLCanvasElement) =>
      new T.Mesh(
        track(new T.PlaneGeometry(w, h)),
        track(
          new T.MeshBasicMaterial({
            map: colorTexture(T, track, canvas),
            transparent: true,
            toneMapped: false,
          }),
        ),
      );
    const disc = (radius: number, depth: number, material: THREE.Material) =>
      new T.Mesh(
        track(
          new T.CylinderGeometry(radius, radius, depth, 48).rotateX(
            Math.PI / 2,
          ),
        ),
        material,
      );
    const ring = (radius: number, tube: number, material: THREE.Material) =>
      new T.Mesh(track(new T.TorusGeometry(radius, tube, 12, 64)), material);

    const laptop = add(world, new T.Group(), -2.15, FLOOR, 0.35);
    laptop.rotation.y = 0.38;
    const base = add(laptop, plate(2, 1.3, 0.09, 0.09, silver), 0, 0.045, 0);
    base.rotation.x = -Math.PI / 2;
    const keys = add(laptop, picture(1.7, 0.7, keysCanvas()), 0, 0.093, -0.15);
    keys.rotation.x = -Math.PI / 2;
    keys.castShadow = false;
    const lid = add(laptop, new T.Group(), 0, 0.09, -0.63);
    lid.rotation.x = -0.24;
    add(lid, plate(2, 1.28, 0.06, 0.09, steel), 0, 0.64, 0);
    add(lid, picture(1.84, 1.12, screenCanvas()), 0, 0.64, 0.032);

    const card = add(world, new T.Group(), 1.55, FLOOR, -0.05);
    card.rotation.y = -0.3;
    const foot = add(card, plate(2.6, 0.9, 0.12, 0.1, steel), 0, 0.06, 0);
    foot.rotation.x = -Math.PI / 2;
    add(card, plate(1.5, 0.16, 0.08, 0.02, silver), -0.25, 0.2, 0);
    add(card, plate(3, 1.2, 0.42, 0.12, steel), 0, 0.86, 0);
    add(card, plate(0.07, 1.4, 0.5, 0.02, silver), -1.53, 0.84, 0);
    add(card, plate(2.86, 0.045, 0.05, 0.02, wine), 0, 1.4, 0.21);
    const blade = track(new T.BoxGeometry(0.1, 0.28, 0.018));
    const fans = [-0.95, 0, 0.95].map((x) => {
      add(card, disc(0.43, 0.03, dark), x, 0.84, 0.21);
      add(card, ring(0.44, 0.022, silver), x, 0.84, 0.225);
      const fan = add(card, new T.Group(), x, 0.84, 0.25);
      for (let i = 0; i < 9; i++) {
        const arm = add(fan, new T.Group());
        arm.rotation.z = (i / 9) * Math.PI * 2;
        const wing = add(arm, new T.Mesh(blade, steel), 0, 0.25, 0);
        wing.rotation.set(0, 0.55, -0.3);
      }
      add(fan, disc(0.12, 0.06, wine));
      return fan;
    });

    // The model: layers held above the card, lit one after another while it answers.
    const model = add(world, new T.Group(), 1.55, 0.35, -0.05);
    model.rotation.y = 0.5;
    const layers = Array.from({ length: LAYERS }, (_, i) => {
      const material = metal(T, track, i % 2 ? 0xd9d9de : 0x8a0524, 0.24);
      material.emissive = linear(T, 0xff2d62);
      material.emissiveIntensity = 0;
      const layer = add(
        model,
        plate(0.95, 0.95, 0.07, 0.12, material),
        0,
        i * 0.17,
        0,
      );
      layer.rotation.x = -Math.PI / 2;
      return material;
    });

    const tunnel = new T.CatmullRomCurve3([
      new T.Vector3(-2.38, 0.02, -0.45),
      new T.Vector3(-2.25, 0.95, -0.4),
      new T.Vector3(-1.25, 1.85, -0.25),
      new T.Vector3(0.25, 2.08, -0.1),
      new T.Vector3(1.3, 1.78, -0.05),
      new T.Vector3(1.55, 1.24, -0.05),
    ]);
    const tube = add(
      world,
      new T.Mesh(
        track(new T.TubeGeometry(tunnel, 96, 0.14, 24)),
        track(
          new T.MeshPhysicalMaterial({
            color: linear(T, 0xb9bcc6),
            transparent: true,
            opacity: 0.3,
            roughness: 0.08,
            clearcoat: 1,
            depthWrite: false,
          }),
        ),
      ),
    );
    tube.castShadow = false;
    tube.receiveShadow = false;
    // Drawn after the beads, which are inside it.
    tube.renderOrder = 1;
    for (const share of [0, 0.25, 0.5, 0.75, 1]) {
      const at = tunnel.getPointAt(share);
      const collar = add(world, ring(0.15, 0.024, steel), at.x, at.y, at.z);
      collar.castShadow = false;
      collar.quaternion.setFromUnitVectors(
        new T.Vector3(0, 0, 1),
        tunnel.getTangentAt(share),
      );
    }
    const bead = track(new T.SphereGeometry(0.068, 24, 16));
    // Their shadows would land on the floor as stray specks.
    const small = (material: THREE.Material) => {
      const mesh = add(world, new T.Mesh(bead, material));
      mesh.castShadow = false;
      return mesh;
    };
    const beads = [true, false].flatMap((out) =>
      Array.from({ length: BEADS }, (_, i) => ({
        mesh: small(out ? wine : steel),
        out,
        start: (i + (out ? 0 : 0.5)) / BEADS,
      })),
    );

    add(world, caption(T, track, "YOUR COMPUTER"), -1.95, FLOOR - 0.42, 1);
    add(world, caption(T, track, "YOUR RENTED GPU"), 1.45, FLOOR - 0.42, 1);
    add(world, caption(T, track, "SSH TUNNEL"), -0.3, 2.42, 0);

    const floor = add(
      world,
      new T.Mesh(
        track(new T.PlaneGeometry(14, 14)),
        track(new T.ShadowMaterial({ opacity: 0.12 })),
      ),
      0,
      FLOOR,
      0,
    );
    floor.rotation.x = -Math.PI / 2;
    floor.castShadow = false;

    return { world, fans, model, layers, beads, tunnel };
  },
  frame(s, f) {
    // Without motion, a moment when no bead is behind a collar or another bead.
    const t = f.reduced ? TRIP * 0.16 : f.time;
    for (const fan of s.fans) fan.rotation.z = -t * 3.2;
    for (const { mesh, out, start } of s.beads) {
      const share = (t / TRIP + start) % 1;
      s.tunnel.getPointAt(out ? share : 1 - share, mesh.position);
      // Two lanes, so prompts and answers pass each other. Both shrink into the ends.
      mesh.position.z += out ? 0.05 : -0.05;
      mesh.scale.setScalar(ease(Math.min(1, share * 12, (1 - share) * 12)));
    }
    s.layers.forEach((material, i) => {
      // From the top layer down, once for each prompt that arrives.
      const wave = (t / TRIP) * BEADS - (LAYERS - 1 - i) * 0.14;
      material.emissiveIntensity = f.reduced
        ? 0
        : 0.45 * Math.max(0, Math.sin(wave * Math.PI * 2)) ** 3;
    });
    s.model.position.y = 0.35 + Math.sin(t * 0.9) * 0.03;
    s.world.rotation.y = f.reduced
      ? 0
      : Math.sin(f.time * 0.35) * 0.07 + f.pointer.x * 0.5;
  },
};
