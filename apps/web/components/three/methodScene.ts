// The methodology as a layered instrument: price sources on the rim, the outlier filter, the
// median at the head of a stepped lens, three operators and the narrative ring. After
// docs/references/siliqua-methodology-v3.html. Every count and weight is illustrative.
import type * as THREE from "three";
import * as art from "./methodArt";
import { ease, type SceneDef } from "./mount";
import { band, terrain } from "./narrativeArt";
import {
  type Floating,
  type Ink,
  type Point,
  panel,
  round,
  shadow,
  sway,
} from "./panel";
import { colorTexture, linear, texture } from "./scenes";

const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
const [CX, CY] = art.HUB;
// Degrees of the narrative ring on the lower rim.
const SPLIT_FROM = 42;
const SPLIT_SWEEP = 56;

type MethodState = {
  world: THREE.Group;
  floating: Floating;
  scan: THREE.Object3D;
  spinners: [outer: THREE.Object3D, inner: THREE.Object3D];
};

// Paints in layout pixels onto a card whose top left corner is at `left`, `top`.
const at = (left: number, top: number, paint: (c: Ink) => void) => (c: Ink) => {
  c.translate(-left, -top);
  paint(c);
};

// The corners of a rounded rectangle given by its top left corner.
const box = (x: number, y: number, w: number, h: number, r: number): Point[] =>
  (
    [
      [x + w - r, y + r, -90],
      [x + w - r, y + h - r, 0],
      [x + r, y + h - r, 90],
      [x + r, y + r, 180],
    ] as const
  ).flatMap(([cx, cy, from]) =>
    Array.from({ length: 7 }, (_, i): Point => {
      const a = (from + i * 15) * DEGREE;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }),
  );

export const methodScene: SceneDef<MethodState> = {
  aspect: 0.94,
  fill: true,
  room: true,
  camera: { position: [0, 0, 13.2], lookAt: [0, -0.05, 0] },
  build(T, scene, track, key) {
    const kit = panel(T, scene, track, key, {
      size: art.SIZE,
      centre: [282, 211.5],
      depth: 2,
    });
    const { world, board, put, slab, outlined, disc, decal, floating } = kit;
    const { white } = kit.materials;
    // The steps of the well throw real shadows on each other.
    key.castShadow = true;
    key.position.set(4, 5, 12);

    const solid = (face: number, side: number, roughness = 0.45) => [
      kit.matte(face, roughness),
      kit.matte(side, roughness),
    ];
    const base = solid(0xc4c1bf, 0x9d9997, 0.5);
    const plate = solid(0xe1dfdd, 0xb3afad);
    const bright = solid(0xebeae8, 0xc2bebc, 0.4);
    const paper = solid(0xf7f6f5, 0xcfcbca, 0.35);
    const steel = solid(0xb9b5b3, 0x8d8886, 0.4);
    // Lambert has no highlight, so the deep colours stay deep under the room light.
    const deep = (face: number, side: number) => [
      kit.lambert(face),
      kit.lambert(side),
    ];
    const ink = deep(0x120b0e, 0x2a2325);
    const wine = deep(0x7a0a26, 0x4d0a1a);
    const rose = deep(0xa81c3e, 0x5c1226);
    const wineFace = kit.lambert(0x7a0a26);
    const inkFace = kit.lambert(0x120b0e);

    const raise = (
      points: Point[],
      z: number,
      height: number,
      material: THREE.Material[],
      bevel = 0.8,
    ) => outlined(slab(points, z, height, material, bevel));
    const sector = (
      inner: number,
      outer: number,
      from: number,
      to: number,
      z: number,
      height: number,
      material: THREE.Material[],
      bevel = 0.6,
    ) =>
      raise(band(art.HUB, inner, outer, from, to), z, height, material, bevel);
    // A whole ring has a hole, which an outline of points cannot cut.
    const annulus = (
      inner: number,
      outer: number,
      z: number,
      height: number,
      material: THREE.Material[],
      bevel: number,
    ) => {
      const shape = new T.Shape().absarc(0, 0, outer, 0, TAU, false);
      shape.holes.push(new T.Path().absarc(0, 0, inner, 0, TAU, true));
      const mesh = new T.Mesh(
        new T.ExtrudeGeometry(shape, {
          depth: height,
          bevelEnabled: true,
          bevelSize: bevel,
          bevelThickness: bevel,
          bevelSegments: 2,
          curveSegments: 96,
        }),
        material,
      );
      put(outlined(mesh), CX, CY, z + bevel);
    };
    // A drawing around the hub, painted in layout pixels.
    const layer = (
      z: number,
      radius: number,
      paint: (c: Ink) => void,
      sharpness = 4,
    ) =>
      decal(
        CX,
        CY,
        radius * 2,
        radius * 2,
        0,
        z,
        (c) => {
          c.translate(radius - CX, radius - CY);
          paint(c);
        },
        sharpness,
      ).mesh;

    // A soft shadow on the page, down and to the left.
    kit.sheet(
      -22,
      (c) =>
        shadow(c, [round(CX, CY, 166)], {
          x: -10,
          y: 14,
          blur: 22,
          alpha: 0.34,
          scale: 2,
        }),
      2,
    );

    // The lens well: a dark floor, stepped rings of ground and the walls between them.
    slab(round(CX, CY, 128), 0, 5, ink, 0.5);
    const land = terrain(896, 3, { stops: art.GROUND, craters: 150 });
    art.grain(land.colour);
    const colour = colorTexture(T, track, land.colour);
    const normal = texture(T, track, land.normal);
    for (const [inner, outer, z, tint] of [
      [100, 118, 14, 0x8a8584],
      [76, 100, 11.5, 0xe2dedc],
      [52, 76, 9, 0xcbc6c5],
      [30, 52, 7, 0xa49f9e],
    ] as const) {
      const geometry = new T.RingGeometry(inner, outer, 160, 1);
      const at = geometry.getAttribute("position");
      const uv = geometry.getAttribute("uv");
      // One picture runs across all four steps.
      for (let i = 0; i < at.count; i++)
        uv.setXY(i, at.getX(i) / 256 + 0.5, at.getY(i) / 256 + 0.5);
      put(
        new T.Mesh(
          geometry,
          new T.MeshLambertMaterial({
            color: linear(T, tint),
            map: colour,
            normalMap: normal,
            normalScale: new T.Vector2(2.6, 2.6),
          }),
        ),
        CX,
        CY,
        z,
      );
    }
    const wallSide = kit.lambert(0x2a2325);
    wallSide.side = T.DoubleSide;
    const lip = new T.LineBasicMaterial({
      color: linear(T, 0xefeaea),
      transparent: true,
      opacity: 0.55,
    });
    track(lip);
    for (const [r, from, to] of [
      [118, 14, 19.5],
      [100, 11.5, 14],
      [76, 9, 11.5],
      [52, 7, 9],
    ] as const) {
      put(
        new T.Mesh(
          new T.CylinderGeometry(r, r, to - from, 160, 1, true).rotateX(
            Math.PI / 2,
          ),
          wallSide,
        ),
        CX,
        CY,
        (from + to) / 2,
      );
      const edge = new T.BufferGeometry().setFromPoints(
        Array.from({ length: 160 }, (_, i) => {
          const a = (i / 160) * TAU;
          return new T.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
        }),
      );
      put(new T.LineLoop(track(edge), lip), CX, CY, to + 0.05);
    }

    // Stacked plates.
    annulus(126, 182, 0, 8, base, 1.2);
    raise(band([CX + 6, CY + 6], 160, 184, 10, 80), 2, 7, steel, 1);
    annulus(126, 176, 9, 4, plate, 1);
    annulus(126, 150, 9, 6, bright, 1);
    raise(band([CX - 5, CY - 4], 152, 181, 196, 292), 10, 4, bright);
    annulus(118, 128, 17, 1.5, ink, 0.5);
    annulus(134, 136, 17, 1, steel, 0.3);

    // Burgundy accents.
    sector(152, 177, -96, -48, 14, 4.5, wine, 0.8);
    sector(150, 190, 134, 170, 14, 5, wine, 0.8);
    sector(158, 177, 8, 38, 14, 4.5, wine, 0.8);
    sector(138, 143, 136, 200, 17, 2.5, rose, 0.4);
    sector(141, 146, -32, 12, 17, 2.5, rose, 0.4);
    sector(176.5, 179, -96, -48, 14, 1.5, ink, 0.3);
    raise(box(272, 34, 16, 11, 1), 18, 2, paper, 0.4);

    // Source studs: burgundy pass the filter, black are outliers.
    for (const { angle, outlier } of art.STUDS) {
      const [x, y] = art.around(art.STUD_RADIUS, angle);
      disc(x, y, 7, 15, 1.5, white);
      disc(x, y, 5, 16.5, 3, outlier ? inkFace : wineFace);
      disc(x, y, 1.6, 19.5, 0.8, white);
    }
    // Narrative ring: each arc follows its share.
    let from = SPLIT_FROM;
    for (const { bps, colour: tone } of art.SPLIT) {
      const span = (bps / 10_000) * SPLIT_SWEEP;
      const gap = Math.min(0.7, span / 4);
      sector(
        153,
        163,
        from + gap / 2,
        from + span - gap / 2,
        15,
        3,
        deep(tone, tone),
        0.3,
      );
      from += span;
    }

    // Small panels and parts.
    kit.pad(120, 150, 10, 28, 5, -12, 17, 3, ink);
    raise(box(130, 190, 76, 17, 2), 19, 2.5, wine, 0.5);
    raise(box(303, 297, 28, 15, 7.5), 17, 2.5, paper, 0.5);
    for (const [x, y] of [
      [364, 62],
      [383, 71],
    ] as const) {
      disc(x, y, 8, 14, 5, wineFace);
      disc(x, y, 3.4, 19, 1.5, white);
    }
    kit.pad(429, 115, 36, 14, 7, 50, 14, 5, steel);
    kit.pad(421, 119, 12, 6, 3, 50, 19, 1, wine);
    art.OPERATORS.forEach(([x, y], i) => {
      disc(x, y, 6.5, 14, 3, i === 1 ? wineFace : white);
    });
    for (let i = 0; i < 5; i++)
      raise(box(318 + i * 9, 44, 6, 4, 1.5), 14.5, 1.2, steel, 0.2);

    // The title tab and the median card stand over the well and float a little.
    const tab = raise(box(276, 74, 92, 44, 3), 18, 2, paper, 0.6);
    const title = decal(
      322,
      96,
      92,
      44,
      0,
      21.8,
      at(276, 74, art.titleTab),
      10,
    );
    kit.float(tab, title.mesh);
    const card = raise(box(366, 135, 104, 73, 4), 21, 5, ink);
    const stripe = raise(box(370, 139, 96, 10, 2), 27.3, 1, wine, 0.3);
    const median = decal(
      418,
      171.5,
      104,
      73,
      0,
      28.9,
      at(366, 135, art.medianCard),
      10,
    );
    kit.float(card, stripe, median.mesh);

    // A white bar on each step of the well.
    for (const [inner, outer, start, end, z, height, material] of [
      [106, 111, -35, 40, 14, 1.6, paper],
      [106, 110, 150, 205, 14, 1.4, paper],
      [86, 91, 195, 262, 11.5, 1.8, paper],
      [92, 95, 300, 380, 11.5, 1.4, rose],
      [62, 66, 110, 200, 9, 1.8, paper],
      [58, 61, 20, 100, 9, 1.4, rose],
      [38, 42, 200, 330, 7, 1.6, paper],
    ] as const)
      sector(inner, outer, start, end, z, height, material, 0.35);

    // Hub.
    annulus(14, 30, 7, 3, steel, 0.5);
    slab(round(CX, CY, 14), 7, 5, ink, 0.6);
    annulus(12, 15, 12, 1.5, paper, 0.3);
    disc(CX, CY, 3.8, 12, 2, wineFace);
    raise(box(291, 191, 19, 10, 1.5), 11, 2, wine, 0.3);

    // The scanning pane.
    const scan = put(new T.Group(), CX, CY, 19);
    const pane = new T.ShapeGeometry(
      new T.Shape(art.PANE.map(([x, y]) => new T.Vector2(x, -y))),
    );
    scan.add(
      new T.Mesh(
        pane,
        new T.MeshBasicMaterial({
          color: linear(T, 0xffffff),
          transparent: true,
          opacity: 0.17,
          depthWrite: false,
        }),
      ),
      new T.LineSegments(new T.EdgesGeometry(pane), lip),
    );

    // Real shadows fall from and onto the solid parts, before the drawings are added.
    board.traverse((o) => {
      if (o instanceof T.Mesh && !(o.material instanceof T.MeshBasicMaterial))
        o.castShadow = o.receiveShadow = true;
    });

    layer(10.9, art.REACH, art.baseLines);
    // Just above the crescent, the highest of the rim plates.
    layer(15.8, art.REACH, art.rimLines);
    layer(17.4, art.REACH, art.bezelLines);
    layer(20.4, art.REACH, art.operatorMarks);
    layer(21.6, art.REACH, art.accentText);
    for (const { z, outer, paint } of art.LEVELS) layer(z, outer, paint, 5);
    layer(12.7, 24, art.hubLines, 8);
    layer(14.4, 100, art.hubLabels);
    layer(22.8, art.REACH, art.filterTag, 5);
    layer(20.6, art.REACH, art.minimumPill);
    const outer = layer(14.6, 116, art.outerSpinner);
    const inner = layer(9.6, 75, art.innerSpinner, 5);
    kit.release();

    return { world, floating, scan, spinners: [outer, inner] };
  },
  frame(s, f) {
    const t = f.reduced ? 0 : f.time;
    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.5));

    s.scan.rotation.z = -t * 0.28;
    const [outer, inner] = s.spinners;
    outer.rotation.z = -t * 0.08;
    inner.rotation.z = t * 0.18;
    sway(s.world, s.floating, t, entered, f.pointer);
  },
};
