// The market question as a layered panel: a TWAP line crosses its threshold, burgundy above
// and white below, and the gauge follows it. After
// docs/references/siliqua-markets-hero-v3.html. Every value is generated, never data.
import type * as THREE from "three";
import * as art from "./marketArt";
import { ease, type SceneDef } from "./mount";
import {
  type Decal,
  type Floating,
  INK,
  type Point,
  panel,
  round,
  rounded,
  route,
  shadow,
  sway,
  text,
} from "./panel";

const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
// Height of the surface the parts stand on.
const Z = 13;
const RING_SEGMENTS = 96;

type Slider = { knob: THREE.Object3D; phase: number };
type Pulse = { mesh: THREE.Mesh; at: (distance: number) => Point };

type MarketState = {
  world: THREE.Group;
  liquids: THREE.ShaderMaterial[];
  compass: THREE.Object3D;
  sliders: Slider[];
  wave: Decal;
  time: Decal;
  marker: THREE.Object3D;
  needles: { part: THREE.Object3D; speed: number }[];
  dots: THREE.Mesh[];
  dotColours: { lit: THREE.Material; idle: THREE.Material };
  gauge: { face: Decal; arc: THREE.BufferGeometry };
  floating: Floating;
  pulses: Pulse[];
  blinkers: THREE.Object3D[];
  // What the redrawn cards last showed.
  share: number;
  second: number;
  waveDrawn: number;
};

export const marketScene: SceneDef<MarketState> = {
  aspect: 1,
  fill: true,
  room: true,
  camera: { position: [0, 0, 18.3], lookAt: [0, 0, 0] },
  build(T, scene, track, key) {
    const kit = panel(T, scene, track, key, {
      size: art.SIZE,
      centre: [art.SIZE / 2, art.SIZE / 2],
      depth: 1.05,
    });
    const { world, board, put, slab, roundRect, outlined, pad } = kit;
    const { disc, decal, sheet, float, floating } = kit;
    const { black, white, pale, grey, burgundy, dark, light } = kit.materials;

    // Under the plate: its shadow, the hairline circuits and the black frame.
    sheet(
      -6,
      (c) => {
        shadow(c, [art.OUTLINE, ...art.FRAME], { alpha: 0.22, scale: 3 });
        art.outerLines(c);
      },
      3,
    );
    for (const piece of art.FRAME) slab(piece, -5, 5);

    // The plate, its inset and the lines on it.
    outlined(slab(rounded(art.OUTLINE, 9), 0, 8, light, 1.5));
    slab(
      rounded(
        art.OUTLINE.map(([x, y]) => [
          282 + (x - 282) * 0.94,
          300 + (y - 300) * 0.94,
        ]),
        7,
      ),
      8,
      3,
      [pale, grey],
    );

    // Soft shadows that the raised parts throw on the plate.
    const raised: Point[][] = [
      [
        [160, 112],
        [214, 72],
        [256, 64],
        [264, 80],
        [216, 118],
      ],
      [
        [367, 117],
        [399, 127],
        [456, 167],
        [456, 182],
        [437, 188],
        [381, 144],
      ],
      [
        [158, 282],
        [212, 276],
        [214, 322],
        [160, 327],
      ],
      [
        [343, 350],
        [409, 332],
        [414, 346],
        [352, 369],
      ],
    ];
    sheet(
      Z + 0.1,
      (c) => {
        shadow(
          c,
          [
            ...raised,
            round(433, 230, 29),
            round(68, 232, 26),
            [
              [304, 262],
              [388, 257],
              [392, 320],
              [308, 325],
            ],
          ],
          { x: 3, y: 5, blur: 6, alpha: 0.3, scale: 4 },
        );
        art.plateLines(c);
      },
      4,
    );

    // Black blocks with their readouts.
    const [topPiece, rightPiece, wavePiece, clockPiece] = raised.map((points) =>
      slab(points, Z, 8),
    );
    for (const points of [
      [
        [140, 293],
        [160, 284],
        [176, 330],
        [158, 340],
      ],
      [
        [145, 334],
        [215, 326],
        [217, 339],
        [147, 348],
      ],
    ] as Point[][])
      slab(points, Z, 6);
    // Slanted bars on the upper left shoulder.
    for (let i = 0; i < 6; i++) {
      const x = 130 + i * 6.5;
      const y = 197 - i * 6.5;
      slab(
        [
          [x, y],
          [x + 3.4, y - 3.4],
          [x + 17, y + 10],
          [x + 13.6, y + 13.4],
        ],
        Z,
        3,
        dark,
        0.3,
      );
    }
    const top = decal(210, 92, 100, 20, -27, Z + 9.9, art.topLabel);
    const right = decal(413, 151, 92, 18, 29, Z + 9.9, art.rightLabel);
    const wave = decal(186, 302, 56, 50, -6, Z + 9.9, art.waveform, 6, 0, true);
    const bar = decal(181, 337, 72, 14, -7, Z + 7.9, art.ruler);
    const marker = new T.Mesh(new T.BoxGeometry(3, 7, 1), burgundy);
    marker.position.z = 0.6;
    bar.mesh.add(marker);
    const time = decal(378, 350, 70, 18, -15, Z + 9.9, art.clock, 6, 0, true);
    decal(380, 380, 40, 8, -15, Z + 0.3, (c) =>
      text(c, "ANALOGUE", 0, 4, 4.4, {
        colour: INK,
        weight: 600,
        spacing: 1,
        alpha: 0.5,
      }),
    );
    for (const [piece, face] of [
      [topPiece, top],
      [rightPiece, right],
      [wavePiece, wave],
      [clockPiece, time],
    ] as const)
      if (piece) float(piece, face.mesh);

    // Compass on the left corner.
    disc(68, 232, 26, 0, 4, grey);
    disc(68, 232, 23, 4, 10, black);
    const compass = decal(68, 232, 52, 52, 0, 15, art.compassTicks).mesh;
    decal(68, 232, 52, 52, 0, 15.2, art.compassFace);
    pad(287, 66, 28, 28, 7, 0, 0, 8, [pale, grey]);
    decal(287, 66, 28, 28, 0, 9.5, art.orbitIcon, 12);

    // Small parts: die, port, side pill and twin dials.
    pad(462, 200, 22, 22, 5, 0, Z, 6, dark);
    decal(462, 200, 22, 22, 0, Z + 7.5, art.dice);
    disc(420, 190, 8, Z, 6, black);
    disc(420, 190, 3, Z + 6, 1, white);
    pad(177, 234, 38, 14, 7, 0, Z, 6, dark);
    decal(177, 234, 38, 14, 0, Z + 7.5, art.sides);
    for (const [x, y, r] of [
      [226, 356, 9],
      [241, 369, 10],
    ] as const) {
      disc(x, y, r, Z, 4, white);
      disc(x, y, r - 3, Z + 4, 1.5, pale);
      disc(x, y, 2, Z + 5.5, 2, burgundy);
    }
    const dialCard = decal(233, 362, 50, 40, 0, Z + 8.3, art.dials).mesh;
    const needles = art.DIALS.map(({ x, y, r, speed }) => {
      const part = new T.Group();
      part.position.set(x - 25, 20 - y, 0.5);
      const hand = new T.Mesh(new T.BoxGeometry(r - 2, 0.9, 0.6), burgundy);
      hand.position.x = (r - 2) / 2;
      part.add(hand);
      dialCard.add(part);
      return { part, speed };
    });

    // Panel of slanted sliders, two buttons and a pill.
    pad(347, 292, 90, 68, 12, -4, Z, 4, [white, grey]);
    const sliders = [0, 1, 2, 3].map((i): Slider => {
      const x = 329 + i * 15;
      const y = 289 - i * 1.5;
      pad(x, y, 9.5, 36, 4.7, 36, Z + 4, 1.5, dark);
      pad(x, y, 5.5, 32, 2.7, 36, Z + 5.8, 0.8, [pale, grey]);
      const slot = put(new T.Group(), x, y, Z + 8);
      slot.rotation.z = -36 * DEGREE;
      const knob = new T.Group();
      slot.add(knob);
      disc(0, 0, 4.4, 0, 3.5, white, knob);
      disc(0, 0, 1.8, 3.5, 1, i === 3 ? black : burgundy, knob);
      return { knob, phase: i * 1.7 };
    });
    decal(368, 312, 60, 32, 0, Z + 5.4, art.slotLabels);
    for (const [x, y] of [
      [303, 302],
      [313, 315],
    ] as const) {
      disc(x, y, 6.5, Z + 4, 6, black);
      disc(x, y, 2.2, Z + 10, 1, white);
    }
    pad(329, 332, 30, 15, 7.5, -36, Z + 4, 6, dark);
    decal(329, 332, 30, 15, -36, Z + 11.5, (c) =>
      text(c, "YES", 15, 8, 7.5, {
        weight: 700,
        align: "center",
        spacing: 1,
      }),
    );

    // The gauge: the arc is revealed by the share of its triangles that are drawn.
    const gx = 433;
    const gy = 230;
    disc(gx, gy, 29, Z, 3, white);
    disc(gx, gy, 25, Z + 3, 1.5, pale);
    put(
      new T.Mesh(new T.RingGeometry(18, 24, RING_SEGMENTS), grey),
      gx,
      gy,
      Z + 5,
    );
    const arc = new T.RingGeometry(18, 24, RING_SEGMENTS, 1, Math.PI / 2, TAU);
    // Mirrored, so the arc grows clockwise from the top.
    put(new T.Mesh(arc, black), gx, gy, Z + 5.6).scale.x = -1;
    const face = decal(gx, gy, 56, 56, 0, Z + 6.5, art.gauge, 8, 62, true);

    // The two screens: a square die turned 45 degrees under glass.
    const liquids: THREE.ShaderMaterial[] = [];
    const tile = (
      x: number,
      y: number,
      half: number,
      seed: number,
      z: number,
    ) => {
      // Maps a unit square to the turned die around (cx, cy).
      const place = (cx: number, cy: number) =>
        new T.Matrix4().set(
          half,
          half,
          0,
          cx,
          -half,
          half,
          0,
          -cy,
          0,
          0,
          1,
          0,
          0,
          0,
          0,
          1,
        );
      const parts: THREE.Mesh[] = [];
      const layer = (
        size: number,
        radius: number,
        depth: number,
        height: number,
        shift: number,
        material: THREE.Material[],
      ) => {
        const geometry = new T.ExtrudeGeometry(roundRect(size, size, radius), {
          depth,
          bevelEnabled: true,
          bevelSize: 0.006,
          bevelThickness: 1.1,
          bevelSegments: 3,
          curveSegments: 20,
        }).applyMatrix4(place(x + half * shift, y + half * shift * 1.4));
        const mesh = outlined(new T.Mesh(geometry, material));
        mesh.position.z = height;
        board.add(mesh);
        parts.push(mesh);
      };
      layer(1.16, 0.2, 3, z - 4, 0.04, [pale, grey]);
      layer(1.1, 0.14, 4, z + 1.2, 0.09, [pale, grey]);
      layer(1, 0.11, 8, z + 9.2, 0, light);
      const screen = (material: THREE.Material, height: number) => {
        const geometry = new T.ShapeGeometry(roundRect(0.95, 0.95, 0.1), 24);
        const uv = geometry.getAttribute("uv");
        if (material === kit.glass)
          for (let i = 0; i < uv.count; i++)
            uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
        const mesh = new T.Mesh(geometry.applyMatrix4(place(x, y)), material);
        mesh.position.z = height;
        board.add(mesh);
        parts.push(mesh);
      };
      const liquid = kit.liquid(seed);
      liquids.push(liquid);
      screen(liquid, z + 19.8);
      screen(kit.glass, z + 20.1);
      float(...parts);
    };
    for (const [x, y, r] of [
      [286, 222, 80],
      [276, 462, 40],
    ] as const)
      decal(
        x + r * 0.16,
        y + r * 0.22,
        r * 3.2,
        r * 3.2,
        0,
        Z + 4.5,
        (c) => {
          const s = r * 0.71;
          const cx = r * 1.6;
          shadow(
            c,
            [
              [
                [cx, cx - s * Math.SQRT2],
                [cx + s * Math.SQRT2, cx],
                [cx, cx + s * Math.SQRT2],
                [cx - s * Math.SQRT2, cx],
              ],
            ],
            { x: 0, y: 0, blur: r * 0.3, alpha: 0.38, scale: 3 },
          );
        },
        3,
      );
    decal(322, 141, 60, 44, 0, Z + 0.4, art.bigNumber);
    tile(286, 222, 79, 0, 13.5);
    tile(276, 462, 40, 4.7, 9.5);
    // A trail of dots from the die to the side pill.
    const dots = Array.from({ length: 8 }, (_, i) =>
      disc(200 + i * 3, 230 + i * 2.7, 1, Z, 1, grey),
    );
    decal(222, 165, 90, 44, -45, Z + 0.6, art.title);

    // Details of the neck and the lower die.
    pad(243, 404, 36, 11, 5.5, -45, Z - 2, 4, dark);
    pad(243, 404, 28, 5, 2.5, -45, Z + 2.4, 0.8, [white, grey]);
    pad(232, 437, 28, 15, 3, -45, Z - 2, 4, dark);
    decal(232, 437, 28, 15, -45, Z + 3.5, art.crossBox, 10);
    decal(278, 520, 40, 14, 0, Z - 1.5, art.roundIcons, 10);
    disc(325, 489, 4.5, Z - 2, 3, white);
    disc(325, 489, 1.8, Z + 1, 1, burgundy);

    // Indicator lights.
    const blinkers = (
      [
        [252, 90],
        [122, 231],
        [400, 296],
        [292, 396],
        [214, 466],
      ] as const
    ).map(([x, y]) => disc(x, y, 2.2, Z, 2, burgundy));

    // Signals running along the outer circuits.
    const bead = new T.CylinderGeometry(2.6, 2.6, 1.5, 20).rotateX(Math.PI / 2);
    const pulses = art.CIRCUITS.map(
      (circuit): Pulse => ({
        mesh: put(new T.Mesh(bead, burgundy), 0, 0, -4),
        at: route(circuit),
      }),
    );

    kit.release();

    return {
      world,
      liquids,
      compass,
      sliders,
      wave,
      time,
      marker,
      needles,
      dots,
      dotColours: { lit: burgundy, idle: grey },
      gauge: { face, arc },
      floating,
      pulses,
      blinkers,
      share: -1,
      second: -1,
      waveDrawn: -1,
    };
  },
  frame(s, f) {
    // A still frame with the line on both sides of the threshold.
    const t = f.reduced ? 2.2 : f.time;
    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.5));

    for (const liquid of s.liquids)
      if (liquid.uniforms.t) liquid.uniforms.t.value = t;
    s.compass.rotation.z = -t * 0.25;
    for (const { knob, phase } of s.sliders)
      knob.position.y = Math.sin(t * 0.9 + phase) * 11;
    for (const [i, { mesh, at }] of s.pulses.entries()) {
      const [x, y] = at(t * 55 + i * 90);
      mesh.position.x = x;
      mesh.position.y = -y;
    }
    s.blinkers.forEach((light, i) => {
      light.visible = Math.sin(t * (1.5 + i * 0.35) + i * 2) > -0.4;
    });

    s.marker.position.x = Math.sin(t * 0.6) * 25;
    for (const { part, speed } of s.needles) part.rotation.z = -t * speed;
    s.dots.forEach((dot, i) => {
      const lit = i <= Math.floor(t * 4) % 11;
      dot.material = lit ? s.dotColours.lit : s.dotColours.idle;
    });

    // Redrawing a card uploads a texture, so each one waits until it would change.
    if (t - s.waveDrawn > 0.1) {
      s.waveDrawn = t;
      s.wave.draw(t);
    }
    if (Math.floor(t) !== s.second) {
      s.second = Math.floor(t);
      s.time.draw(t);
    }
    const share = art.shareAbove(Math.floor(t * 3) / 3);
    if (share !== s.share) {
      s.share = share;
      s.gauge.face.draw(share);
      s.gauge.arc.setDrawRange(
        0,
        Math.round((share / 100) * RING_SEGMENTS) * 6,
      );
    }

    sway(s.world, s.floating, t, entered, f.pointer);
  },
};
