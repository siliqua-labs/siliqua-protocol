// The narrative index as a stacked instrument: a large lens ringed by the shares of the newest
// published day, two small lenses and an upper plate with three dials. After
// docs/references/siliqua-narratives-v4.html. Only the ring and the readout carry data.
import type * as THREE from "three";
import type { NarrativeReadout } from "../../lib/narrativeReadout";
import { ease, type SceneDef } from "./mount";
import * as art from "./narrativeArt";
import { type Floating, type Point, panel, round, shadow, sway } from "./panel";
import { colorTexture, linear, texture } from "./scenes";

// The ring runs between the readout and the upper plate, so neither hides a share.
const RING_FROM = 8;
const RING_SWEEP = 278;
const RING_GAP = 1.2;

type NarrativeState = {
  world: THREE.Group;
  floating: Floating;
  scan: THREE.Object3D;
  hands: THREE.Object3D[];
  lenses: THREE.Object3D[];
};

export const narrativeScene = (
  readout: NarrativeReadout,
): SceneDef<NarrativeState> => ({
  aspect: 0.84,
  fill: true,
  room: true,
  camera: { position: [0, 0, 13.8], lookAt: [0, 0, 0] },
  build(T, scene, track, key) {
    const kit = panel(T, scene, track, key, {
      size: art.SIZE,
      centre: art.CENTRE,
      depth: 1.7,
    });
    const { world, put, slab, outlined, disc, sheet, floating } = kit;
    const { white, grey, burgundy, dark, light } = kit.materials;
    const { lambert } = kit;
    const charcoal = [lambert(0x1b1114), lambert(0x2a1d21)];
    const rose = [lambert(0xb23a58), lambert(0x6d1830)];
    const black = lambert(0x0a0708);

    const [hx, hy] = art.HUB;
    const circles: [Point, number][] = [
      [art.HUB, 150],
      [art.LEFT, 57],
      [art.RIGHT, 43],
      [[175, 262], 46],
      [[418, 368], 38],
    ];
    // A soft burgundy shadow far behind everything.
    sheet(
      -16,
      (c) =>
        shadow(c, [...circles.map(([[x, y], r]) => round(x, y, r)), art.LOBE], {
          x: 8,
          y: 26,
          blur: 30,
          alpha: 0.4,
          scale: 2,
        }),
      2,
    );
    sheet(-2, art.outerLines, 4);

    // Black body, in stacked layers.
    for (const [[x, y], r] of circles.slice(3))
      outlined(slab(round(x, y, r), 1, 13, dark));
    outlined(slab(round(hx, hy, 150), 0, 16, dark));
    for (const [[x, y], r] of circles.slice(1, 3))
      outlined(slab(round(x, y, r), 4, 15, dark));
    for (const piece of art.FRAME) outlined(slab(piece, 6, 13, dark));
    // Tab on the left edge of the left dial.
    kit.pad(47.5, 298, 11, 44, 4, 0, 20, 6, dark);
    slab(round(hx, hy, 130), 18, 3, charcoal, 0.5);
    slab(round(...art.LEFT, 49), 20, 2, charcoal, 0.5);
    slab(round(...art.RIGHT, 34), 20, 2, charcoal, 0.5);
    outlined(slab(art.LOBE, 14, 12, dark, 1));

    // The three lenses.
    const shadeMap = colorTexture(T, track, art.vignette());
    const lens = (
      [x, y]: Point,
      r: number,
      z: number,
      size: number,
      seed: number,
    ) => {
      const land = art.terrain(size, seed);
      const colour = colorTexture(T, track, land.colour);
      const ground = put(
        new T.Mesh(
          new T.CircleGeometry(r, 96),
          new T.MeshLambertMaterial({
            map: colour,
            normalMap: texture(T, track, land.normal),
            normalScale: new T.Vector2(2.4, 2.4),
            // Keeps the ridges bright under the soft lights.
            emissive: 0xffffff,
            emissiveMap: colour,
            emissiveIntensity: 0.35,
          }),
        ),
        x,
        y,
        z,
      );
      put(
        new T.Mesh(
          new T.CircleGeometry(r, 96),
          new T.MeshBasicMaterial({
            map: shadeMap,
            transparent: true,
            depthWrite: false,
          }),
        ),
        x,
        y,
        z + 0.15,
      );
      return ground;
    };
    lens(art.HUB, 112, 22.4, 512, 1);
    const lenses = [
      lens(art.LEFT, 38, 23.4, 192, 4),
      lens(art.RIGHT, 26, 23.4, 192, 7),
    ];

    // The ring of shares.
    // Unlit, so each segment has exactly the colour of its mark in the readout.
    const colours = art.SHARE_COLOURS.map((hex) => {
      const flat = new T.MeshBasicMaterial({ color: linear(T, hex) });
      return [flat, flat];
    });
    let from = RING_FROM;
    readout.shares.forEach(({ bps }, i) => {
      const span = (bps / 10000) * RING_SWEEP;
      // Too small a share still shows as a sliver.
      if (bps > 0)
        slab(
          art.band(
            art.HUB,
            112,
            123.5,
            from + Math.min(RING_GAP, span / 4),
            from + Math.max(span - RING_GAP, span * 0.75),
          ),
          22,
          3,
          colours[i % colours.length],
          0.4,
        );
      from += span;
    });
    const bar = (
      centre: Point,
      inner: number,
      outer: number,
      from: number,
      to: number,
      z: number,
      height: number,
      material = light,
    ) =>
      slab(art.band(centre, inner, outer, from, to), z, height, material, 0.4);
    // A thin rail, so the ring of shares stays the strongest circle.
    bar(art.HUB, 126, 127, RING_FROM, RING_FROM + RING_SWEEP, 22, 1, [
      grey,
      grey,
    ]);
    bar(art.HUB, 139, 147, 112, 168, 18, 3);
    bar(art.HUB, 139, 147, 24, 46, 18, 3);
    bar(art.HUB, 139, 147, 174, 200, 18, 3, rose);
    bar(art.HUB, 54, 62, 52, 128, 22, 5);
    bar(art.HUB, 127, 134, -108, -86, 22, 4);
    bar(art.HUB, 66, 70, 200, 300, 22, 2, rose);
    bar(art.LEFT, 45, 50, 20, 335, 22, 4);
    bar(art.LEFT, 52, 56, 200, 318, 21, 2, rose);
    bar(art.RIGHT, 28, 33, -60, 250, 22, 4);
    bar(art.RIGHT, 35, 38, 10, 200, 22, 2, rose);
    slab(
      [
        [303, 200],
        [315, 200],
        [315, 212],
        [303, 212],
      ],
      22,
      5,
      light,
      0.4,
    );
    // Two buttons on the right of the large dial.
    for (const y of [322, 342]) {
      disc(444, y, 8, 19, 6, white);
      disc(444, y, 3, 25, 2, black);
    }

    // Hub.
    disc(hx, hy, 22, 22, 8, black);
    bar(art.HUB, 18, 21, 0, 359.8, 30, 2);
    disc(hx, hy, 5, 30, 4, burgundy);

    // A pane of frosted glass that sweeps around the hub.
    const scan = put(new T.Group(), hx, hy, 29);
    const pane = new T.Mesh(
      new T.ShapeGeometry(
        new T.Shape(
          art
            .band([0, 0], 24, 86, 95, 275)
            .map(([x, y]) => new T.Vector2(x, -y)),
        ),
      ),
      new T.MeshBasicMaterial({
        color: linear(T, 0xffffff),
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
    );
    scan.add(pane);
    for (const piece of [
      art.band([0, 0], 82, 86, 95, 200),
      art.band([0, 0], 24, 27, 95, 275),
    ]) {
      const edge = slab(piece, 0, 1.5, light, 0.3);
      scan.add(edge);
    }

    // Three dials on the upper plate.
    const hands = [272, 322, 372].map((x, i) => {
      slab(round(x, 135, 18), 27, 3, charcoal, 0.5);
      bar([x, 135], 12.5, 15, 0, 359.8, 30.4, 2);
      bar([x, 135], 6, 7, 0, 359.8, 30.4, 1.5, i === 1 ? rose : light);
      const hand = put(new T.Group(), x, 135, 33);
      const needle = new T.Mesh(
        new T.BoxGeometry(11, 2, 1.5),
        i === 1 ? burgundy : white,
      );
      needle.position.x = 5.5;
      hand.add(needle);
      return hand;
    });

    sheet(18.6, art.rimLines, 3);
    sheet(28.4, art.lobeLines, 3);
    sheet(34, (c) => art.hud(c, readout), 4);
    kit.release();

    return { world, floating, scan, hands, lenses };
  },
  frame(s, f) {
    const t = f.reduced ? 1.4 : f.time;
    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.5));

    s.scan.rotation.z = -Math.sin(t * 0.35) * 0.5 - 0.3;
    s.hands.forEach((hand, i) => {
      hand.rotation.z = -t * (0.8 + i * 0.45);
    });
    s.lenses.forEach((lens, i) => {
      lens.rotation.z = (i ? -t : t) * 0.08;
    });
    sway(s.world, s.floating, t, entered, f.pointer);
  },
});
