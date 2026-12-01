// Flat drawings, outlines and terrain of the narrative instrument, in the pixels of its square
// layout.
import { formatBpsPercent } from "../../lib/format";
import { leading, type NarrativeReadout } from "../../lib/narrativeReadout";
import {
  circle,
  dot,
  INK,
  type Ink,
  type Point,
  path,
  rounded,
  segment,
  stroke,
  text,
  triangle,
} from "./panel";
import { canvas2d } from "./scenes";

export const SIZE = 564;
export const CENTRE: Point = [270, 270];
// Centres of the large dial and of the two small ones.
export const HUB: Point = [298, 297];
export const LEFT: Point = [97, 298];
export const RIGHT: Point = [448, 385];

const WHITE = "#fff";
const ROSE = "#e0607c";
const DEGREE = Math.PI / 180;
// One colour per share, repeating, for the ring segments and the marks of the readout.
export const SHARE_COLOURS = [
  0xfbfbfc, 0xb0103f, 0xe0607c, 0xf3c3cf, 0x6d0f24, 0x80838c,
];

export const arc = (
  [cx, cy]: Point,
  r: number,
  from: number,
  to: number,
  steps = 64,
) =>
  Array.from({ length: steps + 1 }, (_, i): Point => {
    const a = (from + ((to - from) * i) / steps) * DEGREE;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

// A band between two radii.
export const band = (
  centre: Point,
  inner: number,
  outer: number,
  from: number,
  to: number,
) => [...arc(centre, outer, from, to), ...arc(centre, inner, to, from)];

// The upper plate that carries the three dials and the title.
export const LOBE: Point[] = rounded(
  [
    [236, 192],
    [236, 120],
    [254, 102],
    [286, 91],
    [322, 86],
    [358, 87],
    [394, 94],
    [424, 109],
    [450, 135],
    [470, 175],
    [485, 208],
    [492, 240],
    [494, 252],
    [506, 262],
    [506, 276],
    [488, 290],
    [342, 292],
    [338, 214],
    [326, 196],
    [306, 190],
  ],
  12,
);

// Angular pieces that break the round outline of the large dial.
export const FRAME: Point[][] = [
  rounded(
    [
      [160, 222],
      [192, 184],
      [240, 168],
      [244, 200],
      [176, 252],
    ],
    7,
  ),
  rounded(
    [
      [146, 352],
      [170, 348],
      [214, 420],
      [262, 442],
      [250, 458],
      [196, 438],
      [160, 398],
    ],
    7,
  ),
  rounded(
    [
      [414, 286],
      [466, 286],
      [466, 336],
      [440, 356],
      [414, 356],
    ],
    8,
  ),
];

const line = (
  c: Ink,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  colour = WHITE,
  width = 0.5,
  alpha = 1,
  dash: number[] = [],
) => {
  segment(c, ax, ay, bx, by);
  stroke(c, colour, width, alpha, dash);
};
const ring = (
  c: Ink,
  [x, y]: Point,
  r: number,
  width = 0.5,
  alpha = 1,
  dash: number[] = [],
  colour = WHITE,
) => {
  circle(c, x, y, r);
  stroke(c, colour, width, alpha, dash);
};
const curve = (
  c: Ink,
  centre: Point,
  r: number,
  from: number,
  to: number,
  width = 0.5,
  alpha = 1,
  dash: number[] = [],
  colour = WHITE,
) => {
  path(c, arc(centre, r, from, to));
  stroke(c, colour, width, alpha, dash);
};
// Radial scale marks; every `major`th one is longer.
function ticks(
  c: Ink,
  [x, y]: Point,
  inner: number,
  outer: number,
  count: number,
  {
    width = 0.4,
    alpha = 0.7,
    major = 0,
    from = 0,
    to = 360,
    colour = WHITE,
  } = {},
) {
  const full = to - from >= 360;
  for (let i = 0; i < count; i++) {
    const a = (from + ((to - from) * i) / (full ? count : count - 1)) * DEGREE;
    const end =
      major && i % major === 0 ? outer + (outer - inner) * 0.9 : outer;
    line(
      c,
      x + Math.cos(a) * inner,
      y + Math.sin(a) * inner,
      x + Math.cos(a) * end,
      y + Math.sin(a) * end,
      colour,
      width,
      alpha,
    );
  }
}
// A small ring with a dot, drawn as a push button.
const knob = (c: Ink, x: number, y: number, centre = WHITE, colour = WHITE) => {
  ring(c, [x, y], 3.6, 0.7, 0.9, [], colour);
  dot(c, x, y, 1.3, centre);
};
const turned = (
  c: Ink,
  value: string,
  x: number,
  y: number,
  angle: number,
  size: number,
  style: Parameters<typeof text>[5],
) => {
  c.save();
  c.translate(x, y);
  c.rotate(angle * DEGREE);
  text(c, value, 0, 0, size, style);
  c.restore();
};

// Hairlines, marks and tags around the instrument, drawn in ink on the page.
export function outerLines(c: Ink) {
  const top: Point = [330, 215];
  curve(c, top, 138, -128, -32, 0.7, 0.9, [], INK);
  curve(c, top, 144, -112, -86, 2, 1, [], INK);
  curve(c, top, 144, -74, -40, 0.4, 0.5, [2, 2], INK);
  turned(c, "10,000 BPS", 416, 91, 30, 4.6, {
    colour: INK,
    weight: 600,
    spacing: 0.9,
    align: "center",
  });
  // Three groups of strokes on the upper left.
  for (const [x, y, count] of [
    [196, 162, 4],
    [214, 150, 2],
    [152, 205, 3],
  ] as const)
    for (let i = 0; i < count; i++)
      line(c, x + i * 4, y - i * 2.2, x + i * 4 + 4, y - i * 2.2 + 8, INK, 1.1);

  curve(c, LEFT, 64, 95, 262, 0.6, 0.8, [], INK);
  curve(c, LEFT, 69, 125, 175, 2.2, 1, [], INK);
  curve(c, LEFT, 69, 190, 235, 0.4, 0.5, [1.5, 2], INK);
  curve(c, RIGHT, 49, -55, 130, 0.6, 0.8, [], INK);
  curve(c, RIGHT, 54, -10, 40, 2, 1, [], INK);
  curve(c, RIGHT, 54, 55, 105, 0.4, 0.6, [1.5, 2], INK);
  curve(c, HUB, 158, 100, 140, 0.4, 0.6, [1, 3], INK);

  // The pill under the large dial.
  path(
    c,
    rounded(
      [
        [262, 459],
        [338, 459],
        [338, 473],
        [262, 473],
      ],
      7,
    ),
    true,
  );
  stroke(c, INK, 0.7, 0.9);
  knob(c, 270, 466, ROSE, INK);
  text(c, "UTC DAY", 278, 466.5, 5, {
    colour: INK,
    weight: 600,
    spacing: 0.6,
  });
  c.fillStyle = INK;
  c.fillRect(315, 463.5, 17, 5);
}

// Scales on the rim of the large dial.
export function rimLines(c: Ink) {
  ring(c, HUB, 146.5, 0.7, 0.8);
  ring(c, HUB, 150.5, 0.3, 0.5, [1, 2]);
  ring(c, HUB, 141.5, 0.4, 0.5, [1.2, 1.8]);
  ticks(c, HUB, 132, 135, 220, { width: 0.3, alpha: 0.55, major: 10 });
  ticks(c, HUB, 137, 139.5, 96, { width: 0.45, alpha: 0.6, major: 8 });
  for (const [i, [x, y]] of (
    [
      [171, 224],
      [165, 241],
      [162, 258],
    ] as const
  ).entries())
    knob(c, x, y, i === 1 ? ROSE : WHITE);
  // Hatched strip on the bezel at the lower left.
  for (let i = 0; i < 16; i++)
    line(c, 166 + i * 3.6, 372 + i * 4.6, 175 + i * 3.6, 366 + i * 4.6);
}

// Details on the upper plate.
export function lobeLines(c: Ink) {
  const centre: Point = [330, 205];
  curve(c, centre, 112, -146, -22, 0.7, 0.6);
  ticks(c, centre, 105, 108, 70, { major: 7, from: -146, to: -26 });
  for (const x of [272, 322, 372]) {
    ring(c, [x, 135], 23, 0.45, 0.6, [1.5, 2]);
    triangle(c, [x - 3, 106], [x + 3, 106], [x, 110.5]);
  }
  // A dotted field, its density falling to the lower rows.
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 13; col++) {
      const o = hash(col, row, 5);
      if (o <= 0.3 + row * 0.05) continue;
      c.globalAlpha = 0.4 + o * 0.6;
      c.fillStyle = o > 0.93 ? ROSE : WHITE;
      c.fillRect(404 + col * 4.2, 168 + row * 4.8, 1.8, 1.8);
    }
  c.globalAlpha = 1;
  for (const half of [8, 4]) {
    c.save();
    c.translate(424, 188);
    c.rotate(45 * DEGREE);
    c.strokeStyle = WHITE;
    c.lineWidth = 0.7;
    c.strokeRect(-half, -half, half * 2, half * 2);
    c.restore();
  }
  for (let i = 0; i < 5; i++)
    line(c, 254 + i * 3.4, 169, 254 + i * 3.4, 181, WHITE, 1.2, 0.8);
  c.fillStyle = "#8d9097";
  c.fillRect(276, 171, 46, 7);
  // Tab on the outer edge of the left dial.
  turned(c, "SILIQUA", 47.5, 298, -90, 4.4, {
    weight: 700,
    align: "center",
    spacing: 1,
  });
  // Chevron on the notch of the right edge.
  path(c, [
    [494, 264],
    [499, 269],
    [494, 274],
  ]);
  stroke(c, WHITE, 1.1);
}

// The scales over the terrain, the three dials and the readout of the newest published day.
export function hud(c: Ink, readout: NarrativeReadout) {
  const [hx, hy] = HUB;
  for (const [r, width, alpha, dash] of [
    [34, 0.4, 0.5, [1.5, 2]],
    [48, 0.5, 0.55, []],
    [76, 0.6, 0.5, []],
    [94, 0.4, 0.5, [1.5, 1.5]],
    [104, 0.5, 0.6, []],
  ] as const)
    ring(c, HUB, r, width, alpha, [...dash]);
  ticks(c, HUB, 96, 99.5, 180, { width: 0.3, major: 10 });
  ticks(c, HUB, 70, 72.5, 72, { alpha: 0.6, major: 6 });
  curve(c, HUB, 88, 150, 270, 1.6, 0.8);
  curve(c, HUB, 58, -60, 30, 1.2, 0.6);
  curve(c, HUB, 48, 120, 200, 1.6, 0.95, [], ROSE);
  for (const angle of [90, 180, 270]) {
    const x = Math.cos(angle * DEGREE);
    const y = Math.sin(angle * DEGREE);
    line(
      c,
      hx + x * 26,
      hy + y * 26,
      hx + x * 108,
      hy + y * 108,
      WHITE,
      0.45,
      0.55,
    );
  }
  for (let angle = 0; angle < 360; angle += 30)
    turned(
      c,
      String(angle).padStart(3, "0"),
      hx + Math.cos(angle * DEGREE) * 108,
      hy + Math.sin(angle * DEGREE) * 108,
      angle + 90,
      3.4,
      { weight: 600, align: "center", spacing: 0.5, alpha: 0.75 },
    );
  triangle(c, [205, 318], [216, 318], [210.5, 327]);

  // Title and readout.
  line(c, hx + 8, hy - 8, 322, 276, WHITE, 0.5, 0.8);
  dot(c, 322, 276, 2, WHITE);
  text(c, "CMI", 328, 231, 9.5, { weight: 600, spacing: 0.4 });
  text(c, "Narratives", 326, 252, 29, { weight: 700, spacing: -0.7 });
  leading(readout, 3).forEach(({ name, bps }, i) => {
    const y = 268 + i * 13.5;
    c.fillStyle = "rgba(12,6,8,.9)";
    c.fillRect(327, y, 122, 12.4);
    const share = readout.shares.findIndex((s) => s.name === name);
    const colour = SHARE_COLOURS[share % SHARE_COLOURS.length] ?? 0xffffff;
    c.fillStyle = `#${colour.toString(16).padStart(6, "0")}`;
    c.fillRect(327, y, 2.6, 12.4);
    text(c, name, 333, y + 6.5, 6.2, { weight: 600 });
    text(c, formatBpsPercent(bps), 445, y + 6.5, 6.4, {
      weight: 700,
      align: "right",
    });
  });
  text(c, readout.date, 449, 232, 5.4, {
    weight: 600,
    align: "right",
    spacing: 0.5,
  });

  // Left dial, tied to the large one by a line.
  ring(c, LEFT, 60.5, 0.5, 0.8);
  ticks(c, LEFT, 52, 54, 90, { width: 0.3 });
  line(c, 60, 298, 134, 298, WHITE, 0.3, 0.5);
  line(c, 97, 261, 97, 335, WHITE, 0.3, 0.5);
  line(c, 134, 298, 188, 298, WHITE, 0.6, 0.9);
  dot(c, 188, 298, 2.4, WHITE);
  ring(c, LEFT, 11, 0.7, 0.9);

  ring(c, RIGHT, 42.5, 0.5, 0.8);
  ticks(c, RIGHT, 38, 40, 60, { width: 0.3, major: 6 });

  // Buttons and hatching on the lower bezel.
  for (const [i, x] of [276, 290, 304].entries())
    knob(c, x, 436, i === 1 ? ROSE : WHITE);
  for (let i = 0; i < 14; i++)
    line(c, 316 + i * 2, 439, 320 + i * 2, 432, WHITE, 0.7, 0.8);
}

// Deterministic value noise, so the terrain is the same on every visit.
function hash(x: number, y: number, seed: number) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
function smooth(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const d = hash(xi, yi + 1, seed);
  const e = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (d - a) * v + (a - b - d + e) * u * v;
}

// Height, then colour: black through burgundy and rose to near white.
const STOPS = [
  [0, 10, 3, 6],
  [0.22, 44, 7, 17],
  [0.45, 110, 16, 38],
  [0.66, 176, 56, 76],
  [0.84, 228, 180, 186],
  [1, 250, 243, 241],
] as const;
type Stops = readonly (readonly [number, number, number, number])[];

function shade(value: number, stops: Stops): [number, number, number] {
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    if (!a || !b || value > b[0]) continue;
    const t = (value - a[0]) / (b[0] - a[0]);
    return [
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      a[3] + (b[3] - a[3]) * t,
    ];
  }
  return [250, 243, 241];
}

// A ridged landscape seen from above: its colours and the matching normal map. Decorative.
export function terrain(
  size: number,
  seed: number,
  { stops = STOPS as Stops, craters = 0 } = {},
) {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 4 + seed * 9;
      const v = (y / size) * 4 + seed * 5;
      const wx = smooth(u * 0.8, v * 0.8, seed + 2) * 1.6;
      const wy = smooth(u * 0.8 + 5, v * 0.8, seed + 3) * 1.6;
      let sum = 0;
      let weight = 0.5;
      let frequency = 1;
      for (let octave = 0; octave < 6; octave++) {
        const q = smooth(
          (u + wx) * frequency,
          (v + wy) * frequency,
          seed + octave,
        );
        sum += (1 - Math.abs(2 * q - 1)) * weight;
        weight *= 0.5;
        frequency *= 2.1;
      }
      heights[y * size + x] = (sum / 0.98) ** 1.6;
    }
  // Bowls with a raised rim.
  for (let n = 0; n < craters; n++) {
    const cx = hash(n * 3, seed, 9) * size;
    const cy = hash(n * 3 + 1, seed, 9) * size;
    const radius = (0.008 + hash(n * 3 + 2, seed, 9) ** 2 * 0.055) * size;
    const depth = 0.14 + hash(n + 99, seed, 9) * 0.22;
    const first = (v: number) => Math.max(0, Math.floor(v - radius * 1.5));
    const past = (v: number) => Math.min(size, v + radius * 1.5);
    for (let y = first(cy); y < past(cy); y++)
      for (let x = first(cx); x < past(cx); x++) {
        const d = Math.hypot(x - cx, y - cy) / radius;
        const bowl = d < 1 ? -(1 - d * d) * depth : 0;
        const rim = Math.exp(-(((d - 1.05) * 5) ** 2)) * depth * 0.55;
        const i = y * size + x;
        heights[i] = (heights[i] ?? 0) + bowl + rim;
      }
  }

  const [colour, colourInk] = canvas2d(size);
  const [normal, normalInk] = canvas2d(size);
  const colours = colourInk.createImageData(size, size);
  const normals = normalInk.createImageData(size, size);
  const at = (x: number, y: number) =>
    heights[
      Math.min(Math.max(y, 0), size - 1) * size +
        Math.min(Math.max(x, 0), size - 1)
    ] ?? 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      colours.data.set(
        [...shade(Math.min(1, Math.max(0, at(x, y) * 1.15)), stops), 255],
        i,
      );
      const nx = -(at(x + 1, y) - at(x - 1, y)) * 16;
      const ny = (at(x, y + 1) - at(x, y - 1)) * 16;
      const length = Math.hypot(nx, ny, 1);
      normals.data.set(
        [nx, ny, 1].map((n) => (n / length / 2 + 0.5) * 255),
        i,
      );
    }
  colourInk.putImageData(colours, 0, 0);
  normalInk.putImageData(normals, 0, 0);
  return { colour, normal };
}

// Darkens the rim of a terrain disc, so it reads as a lens.
export function vignette() {
  const [canvas, c] = canvas2d(256);
  const fade = c.createRadialGradient(128, 128, 50, 128, 128, 128);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.72, "rgba(10,2,5,.3)");
  fade.addColorStop(1, "rgba(4,1,2,.9)");
  c.fillStyle = fade;
  c.fillRect(0, 0, 256, 256);
  return canvas;
}
