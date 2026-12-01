// Layout and canvas drawings of the market panel. Positions are the pixels of a 564 pixel
// square: x right, y down.

import {
  circle,
  dot,
  INK,
  type Ink,
  type Point,
  path,
  segment,
  stroke,
  text,
  triangle,
} from "./panel";

export const SIZE = 564;
export const BURGUNDY = "#a3193f";
export const ROSE = "#d63a62";
const TAU = Math.PI * 2;

// The joined outline of the large diamond, the neck and the small diamond below.
export const OUTLINE: Point[] = [
  [91, 232],
  [255, 67],
  [311, 67],
  [475, 231],
  [313, 393],
  [367, 452],
  [277, 543],
  [185, 453],
  [248, 390],
];

// The point at share `t` of outline edge `edge`, pushed `out` pixels away from the plate.
export function beside(edge: number, t: number, out: number): Point {
  const [ax, ay] = OUTLINE[edge % OUTLINE.length] ?? [0, 0];
  const [bx, by] = OUTLINE[(edge + 1) % OUTLINE.length] ?? [0, 0];
  const length = Math.hypot(bx - ax, by - ay);
  return [
    ax + (bx - ax) * t + ((by - ay) / length) * out,
    ay + (by - ay) * t - ((bx - ax) / length) * out,
  ];
}

// A black frame piece under one edge, with slanted ends.
const band = (edge: number, from: number, to: number, out: number): Point[] => [
  beside(edge, from, -8),
  beside(edge, from + 0.07, out),
  beside(edge, to - 0.07, out),
  beside(edge, to, -8),
];

export const FRAME: Point[][] = [
  band(0, 0.34, 0.99, 17),
  band(0, 0.08, 0.28, 8),
  band(2, 0.02, 0.42, 12),
  band(2, 0.5, 1, 20),
  band(3, 0.42, 0.95, 18),
  band(4, 0.02, 0.8, 11),
  band(7, 0.18, 0.98, 11),
  band(8, 0.02, 0.34, 15),
  band(5, 0.34, 0.82, 10),
  band(6, 0.16, 0.56, 9),
];

// Hairline circuits outside the plate. Pulses travel along them.
export const CIRCUITS: Point[][] = [
  [
    beside(0, 0.06, 6),
    beside(0, 0.16, 28),
    beside(0, 0.78, 28),
    beside(0, 0.86, 38),
    beside(0, 1.02, 38),
  ],
  [
    beside(2, 0.06, 20),
    beside(2, 0.44, 20),
    beside(2, 0.52, 30),
    beside(2, 0.92, 30),
    [504, 222],
    [545, 222],
  ],
  [
    beside(3, 0.18, 8),
    beside(3, 0.28, 28),
    beside(3, 0.84, 28),
    beside(3, 0.96, 12),
    beside(4, 0.5, 22),
    beside(4, 0.96, 18),
  ],
  [
    beside(7, 0.96, 22),
    beside(7, 0.22, 22),
    beside(6, 0.82, 18),
    beside(6, 0.4, 18),
  ],
];

const shrink = (factor: number): Point[] =>
  OUTLINE.map(([x, y]) => [282 + (x - 282) * factor, 300 + (y - 300) * factor]);

// Hairlines and micro text printed on the white plate.
export function plateLines(c: Ink) {
  path(c, shrink(0.97), true);
  stroke(c, INK, 0.6, 0.55);
  path(c, shrink(0.9), true);
  stroke(c, INK, 0.4, 0.3, [2, 2]);
  c.save();
  c.translate(311, 95);
  c.rotate((40 * Math.PI) / 180);
  text(c, "PREDICTION", 0, 0, 8.5, { colour: INK, spacing: 3.2, alpha: 0.65 });
  c.restore();
  text(c, "C H", 170, 249, 5, {
    colour: INK,
    weight: 600,
    spacing: 1.5,
    alpha: 0.45,
  });
  c.beginPath();
  c.arc(292, 217, 104, -2.2, 0.9);
  stroke(c, INK, 0.5, 0.2, [2, 3]);
  c.beginPath();
  c.arc(292, 217, 111, 1.9, 2.9);
  stroke(c, BURGUNDY, 0.9, 0.8);

  // A square target and a ruler near the right corner.
  c.save();
  c.translate(412, 275);
  c.rotate(Math.PI / 4);
  c.strokeStyle = INK;
  c.globalAlpha = 0.55;
  c.lineWidth = 0.6;
  for (const half of [9, 5, 1.5])
    c.strokeRect(-half, -half, half * 2, half * 2);
  c.restore();
  for (let i = 0; i < 12; i++) {
    segment(c, 332 + i * 3.6, 365, 332 + i * 3.6, i % 4 ? 368 : 372);
    stroke(c, INK, 0.5, 0.6);
  }
  // Registration crosses.
  for (let i = 0; i < 30; i++) {
    const x = 140 + ((i * 53) % 300);
    const y = 150 + ((i * 97) % 220);
    segment(c, x - 2, y, x + 2, y);
    stroke(c, INK, 0.4, 0.35);
    segment(c, x, y - 2, x, y + 2);
    stroke(c, INK, 0.4, 0.35);
  }
  // Grey slats along the edges.
  for (const [edge, from, to] of [
    [0, 0.5, 0.78],
    [3, 0.08, 0.3],
    [8, 0.45, 0.8],
    [4, 0.25, 0.7],
    [5, 0.08, 0.28],
  ] as const) {
    segment(c, ...beside(edge, from, -7), ...beside(edge, to, -7));
    stroke(c, "#b9bdc5", 4.5);
    segment(c, ...beside(edge, from, -13), ...beside(edge, to - 0.08, -13));
    stroke(c, INK, 0.5, 0.5);
  }
  // Dot grids.
  for (const [x, y, columns, rows] of [
    [262, 98, 8, 3],
    [124, 238, 4, 6],
    [262, 368, 9, 3],
    [330, 462, 3, 5],
  ] as const)
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++)
        dot(c, x + i * 4, y + j * 4, 0.6, "rgba(13,15,20,.5)");
  text(c, "TWAP · THRESHOLD", 258, 356, 4.4, {
    colour: INK,
    weight: 600,
    spacing: 1,
    alpha: 0.5,
  });
  text(c, "YES  ABOVE", 292, 410, 4.2, {
    colour: BURGUNDY,
    weight: 700,
    spacing: 1,
    align: "center",
  });
  text(c, "NO  EQUAL OR BELOW", 292, 417, 4.2, {
    colour: INK,
    spacing: 0.8,
    align: "center",
    alpha: 0.6,
  });
}

// The circuits, rails and arrow that lie flat outside the plate.
export function outerLines(c: Ink) {
  for (const circuit of CIRCUITS) {
    path(c, circuit);
    stroke(c, INK, 0.7, 0.75);
    for (const end of [circuit[0], circuit.at(-1)]) {
      if (!end) continue;
      dot(c, end[0], end[1], 2, "#fff");
      stroke(c, INK, 0.7);
    }
  }
  // Twin rails off the upper left edge.
  for (const [out, from, to] of [
    [34, 0.5, 0.74],
    [39, 0.46, 0.7],
  ] as const) {
    segment(c, ...beside(0, from, out), ...beside(0, to, out));
    stroke(c, "#8d929c", 2.4);
  }
  triangle(c, [556, 222], [545, 218.5], [545, 225.5], INK);
  // Hatching beside the lower right frame.
  for (let i = 0; i < 9; i++) {
    segment(c, 427 + i * 5.5, 314, 450 + i * 5.5, 280 + (i % 3) * 4);
    stroke(c, INK, i % 3 ? 1.2 : 2.6, 0.9);
  }
}

export function compassTicks(c: Ink) {
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const inner = i % 5 ? 21 : 19;
    segment(
      c,
      26 + Math.cos(a) * inner,
      26 + Math.sin(a) * inner,
      26 + Math.cos(a) * 22.5,
      26 + Math.sin(a) * 22.5,
    );
    stroke(c, "#fff", i % 5 ? 0.35 : 0.7);
  }
}

export function compassFace(c: Ink) {
  const middle = { align: "center" as CanvasTextAlign };
  text(c, "N", 26, 9.5, 5.5, { ...middle, weight: 700 });
  text(c, "24H", 26, 30, 8, { ...middle, weight: 600 });
  text(c, "TWAP", 26, 38, 3.4, { ...middle, spacing: 0.8, alpha: 0.7 });
  triangle(c, [26, 13], [29, 19], [23, 19], ROSE);
  circle(c, 9, 28, 1.6);
  stroke(c, "#fff", 0.6);
}

export function orbitIcon(c: Ink) {
  circle(c, 14, 14, 6);
  stroke(c, INK, 0.8);
  c.beginPath();
  c.ellipse(14, 14, 10.5, 3, -0.5, 0, TAU);
  stroke(c, INK, 0.8);
  dot(c, 14, 14, 2.2, BURGUNDY);
}

export function topLabel(c: Ink) {
  text(c, "A", 12, 8, 7);
  text(c, "4", 24, 8, 7);
  text(c, "TWAP 24H", 92, 8, 7.5, {
    align: "right",
    weight: 600,
    spacing: 0.5,
  });
  triangle(c, [34, 5], [40, 11], [28, 11]);
  c.fillRect(10, 14, 84, 0.6);
  for (let i = 0; i < 22; i++) c.fillRect(10 + i * 4, 12, 0.5, i % 5 ? 2 : 4);
}

export function rightLabel(c: Ink) {
  triangle(c, [8, 9], [15, 5], [15, 13]);
  c.fillRect(20, 8.5, 22, 0.6);
  c.fillStyle = ROSE;
  c.fillRect(20, 8, 8, 1.6);
  text(c, "T-24H", 70, 9, 8, { align: "right", weight: 600, spacing: 0.5 });
  triangle(c, [84, 9], [77, 5], [77, 13]);
}

// Height of the TWAP line below the threshold, in canvas pixels, at `x` and time `t`.
const twap = (x: number, t: number) =>
  Math.sin(x * 0.3 + t * 1.6) * 9 + Math.sin(x * 0.11 - t) * 6;

// The share the gauge shows, which rises when the end of the line is above the threshold.
export const shareAbove = (t: number) => Math.round(62 - twap(53, t) * 1.4);

export function waveform(c: Ink, t: number) {
  segment(c, 3, 25, 53, 25);
  stroke(c, "#fff", 0.4, 0.5, [1.5, 1.5]);
  // A faint mirrored strand with rungs behind the line itself.
  for (let x = 3; x <= 53; x += 3.5) {
    segment(c, x, 25 + twap(x, t), x, 25 - twap(x, t) * 0.7);
    stroke(c, "#fff", 0.35, 0.35);
  }
  for (let x = 4; x <= 53; x++) {
    segment(c, x - 1, 25 - twap(x - 1, t) * 0.7, x, 25 - twap(x, t) * 0.7);
    stroke(c, "#fff", 0.4, 0.4);
    const y = 25 + twap(x, t);
    segment(c, x - 1, 25 + twap(x - 1, t), x, y);
    stroke(c, y < 25 ? ROSE : "#fff", 1.2);
  }
  const head = 25 + twap(53, t);
  dot(c, 53, head, 1.6, head < 25 ? ROSE : "#fff");
  text(c, "TWAP", 4, 5, 3.6, { weight: 600, spacing: 0.8, alpha: 0.75 });
}

// The marker that slides along the ruler is a mesh, so the card is drawn once.
export function ruler(c: Ink) {
  c.fillStyle = "#fff";
  c.fillRect(6, 6.7, 60, 0.6);
  for (let i = 0; i < 13; i++) c.fillRect(6 + i * 5, 5.2, 0.5, 3.2);
}

export function clock(c: Ink, t: number) {
  const two = (n: number) => String(n).padStart(2, "0");
  const minutes = 23 + (Math.floor(t / 60) % 36);
  triangle(c, [6, 5.5], [11, 9], [6, 12.5]);
  text(c, `00:${two(minutes)}:${two(Math.floor(t) % 60)}`, 15, 9, 8.5, {
    weight: 600,
    spacing: 0.4,
  });
  for (let i = 0; i < 4; i++) {
    c.fillStyle = (Math.floor(t * 3) + i) % 4 ? "#fff" : ROSE;
    c.fillRect(57 + i * 2.6, 5, 1.4, 8);
  }
}

export function gauge(c: Ink, share: number) {
  const middle = { colour: INK, align: "center" as CanvasTextAlign };
  text(c, `${share}%`, 28, 26.5, 11, { ...middle, weight: 700 });
  text(c, "ABOVE", 28, 35.5, 3.6, {
    ...middle,
    weight: 600,
    spacing: 0.8,
    alpha: 0.6,
  });
  const a = -Math.PI / 2 + (share / 100) * TAU;
  dot(c, 28 + Math.cos(a) * 21, 28 + Math.sin(a) * 21, 2.4, BURGUNDY);
}

// Centre, radius and speed of the twin dials on their card. The needles are meshes.
export const DIALS = [
  { x: 18, y: 14, r: 9.5, speed: 0.6 },
  { x: 33, y: 27, r: 10.5, speed: -0.8 },
];

export function dials(c: Ink) {
  for (const { x, y, r } of DIALS) {
    circle(c, x, y, r);
    stroke(c, INK, 0.5);
    circle(c, x, y, r - 2.4);
    stroke(c, INK, 0.3, 0.4, [0.8, 1.2]);
  }
  const label = { colour: INK, weight: 700, spacing: 0.5, alpha: 0.6 };
  text(c, "S2", 3, 33, 4.4, label);
  text(c, "J4", 40, 6, 4.4, label);
}

export function dice(c: Ink) {
  for (const [x, y] of [
    [7, 7],
    [15, 7],
    [7, 15],
  ] as const)
    dot(c, x, y, 2, "#fff");
  dot(c, 15, 15, 2, ROSE);
}

export function sides(c: Ink) {
  text(c, "YES ▲", 6, 4.8, 4.6, { weight: 700 });
  text(c, "NO  ▼", 6, 9.2, 4.6, { colour: "#c3cad4" });
}

export function slotLabels(c: Ink) {
  ["06", "12", "18", "24"].forEach((value, i) => {
    text(c, value, 5 + i * 13, 22 - i * 5.4, 4.2, {
      colour: INK,
      weight: 600,
      alpha: 0.65,
    });
  });
  segment(c, 2, 28, 56, 5);
  stroke(c, "#b9bdc5", 2);
}

export function crossBox(c: Ink) {
  for (let i = 0; i < 4; i++) {
    segment(c, 3 + i * 5, 3, 9 + i * 5, 11);
    stroke(c, "#fff", 0.8);
    segment(c, 9 + i * 5, 3, 3 + i * 5, 11);
    stroke(c, "#fff", 0.8);
  }
}

export function roundIcons(c: Ink) {
  for (const x of [7, 20, 33]) {
    circle(c, x, 7, 4.5);
    stroke(c, INK, 0.5);
    circle(c, x, 7, 1.4);
    stroke(c, INK, 0.5);
  }
}

export function bigNumber(c: Ink) {
  text(c, "24", 30, 22, 40, {
    colour: INK,
    weight: 500,
    align: "center",
    spacing: -1,
  });
}

export function title(c: Ink) {
  text(c, "Markets", 45, 22, 21, {
    colour: INK,
    weight: 400,
    align: "center",
    spacing: 0.2,
  });
}
