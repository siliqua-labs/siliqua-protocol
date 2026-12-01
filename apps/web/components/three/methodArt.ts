// Layout and flat drawings of the methodology instrument, in the pixels of the reference
// drawing: x right, y down. Text states rules of the methodology, never data.
import { rng } from "../../lib/rng";
import { arc } from "./narrativeArt";
import {
  circle,
  type Ink,
  type Point,
  path,
  segment,
  stroke,
  text,
  triangle,
} from "./panel";

export const SIZE = 564;
export const HUB: Point = [275, 212];
// Nothing of the instrument reaches further from the hub than this.
export const REACH = 194;

const [CX, CY] = HUB;
const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
const WHITE = "#fff";
const DARK = "#14090c";
const SEAM = "#3a3234";
const WINE = "#8a1530";
const ROSE = "#d63a5c";

// Grey ground of the lens well: height, then colour.
export const GROUND = [
  [0, 8, 6, 7],
  [0.3, 44, 40, 41],
  [0.55, 100, 96, 95],
  [0.8, 172, 168, 166],
  [1, 236, 234, 232],
] as const;

// Angles of the nine source studs on the upper left rim; two of them are outliers.
export const STUDS = Array.from({ length: 9 }, (_, i) => ({
  angle: 209 + i * 6.6,
  outlier: i === 2 || i === 6,
}));
export const STUD_RADIUS = 164;
// Illustrative split of the narrative ring: five narratives and OTHER.
export const SPLIT = [
  { bps: 3400, colour: 0x4d0013 },
  { bps: 2600, colour: 0x8e0f2d },
  { bps: 1900, colour: 0xbd2f55 },
  { bps: 1200, colour: 0xdb6281 },
  { bps: 700, colour: 0xea9aad },
  { bps: 200, colour: 0xaeaeb6 },
] as const;
// The three operators, as buttons on the lower rim.
export const OPERATORS: Point[] = [
  [192, 368],
  [208, 370],
  [224, 368],
];
export const SCREWS_ON_RIM = Array.from(
  { length: 12 },
  (_, i) => i * 30 + 15,
).filter((a) => a < 40 || (a > 130 && a < 196) || a > 265);

export const around = (radius: number, degrees: number): Point => [
  CX + Math.cos(degrees * DEGREE) * radius,
  CY + Math.sin(degrees * DEGREE) * radius,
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
  r: number,
  colour = WHITE,
  width = 0.5,
  alpha = 1,
  dash: number[] = [],
  from = 0,
  to = 360,
  [x, y]: Point = HUB,
) => {
  c.beginPath();
  c.arc(x, y, r, from * DEGREE, to * DEGREE);
  stroke(c, colour, width, alpha, dash);
};
// Tick marks around the hub; every `major`th one is longer.
const ticks = (
  c: Ink,
  inner: number,
  outer: number,
  count: number,
  colour = WHITE,
  width = 0.4,
  alpha = 1,
  major = 0,
) => {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * 360;
    const long = major && i % major === 0 ? (outer - inner) * 0.9 : 0;
    line(
      c,
      ...around(inner, angle),
      ...around(outer + long, angle),
      colour,
      width,
      alpha,
    );
  }
};
// Text that follows a circle, from `start`. Along the bottom it runs towards smaller angles;
// `over` the top it runs towards larger ones, so it never reads upside down.
const bent = (
  c: Ink,
  value: string,
  radius: number,
  start: number,
  size: number,
  colour: string,
  alpha = 0.85,
  over = false,
) => {
  const way = over ? 1 : -1;
  let angle = start;
  c.font = `700 ${size}px ui-sans-serif,system-ui,sans-serif`;
  for (const letter of value) {
    const advance = (c.measureText(letter).width + 1.1) / radius / DEGREE;
    const middle = angle + (way * advance) / 2;
    const [x, y] = around(radius, middle);
    c.save();
    c.translate(x, y);
    c.rotate((middle + way * 90) * DEGREE);
    text(c, letter, 0, 0, size, {
      colour,
      weight: 700,
      align: "center",
      alpha,
    });
    c.restore();
    angle += way * advance;
  }
};
const clip = (c: Ink, inner: number, outer: number) => {
  c.beginPath();
  c.arc(CX, CY, outer, 0, TAU);
  c.arc(CX, CY, inner, 0, TAU, true);
  c.clip("evenodd");
};
// Light and shade that travel round a plate, so flat white reads as brushed.
const sheen = (
  c: Ink,
  inner: number,
  outer: number,
  start: number,
  strength: number,
) => {
  c.save();
  clip(c, inner, outer);
  const turn = c.createConicGradient(start * DEGREE, CX, CY);
  const lit = (share: number) => `rgba(255,255,255,${strength * share})`;
  const shaded = (share: number) => `rgba(40,30,32,${strength * share})`;
  turn.addColorStop(0, lit(1));
  turn.addColorStop(0.22, shaded(0.4));
  turn.addColorStop(0.5, lit(0.8));
  turn.addColorStop(0.78, shaded(0.55));
  turn.addColorStop(1, lit(1));
  c.fillStyle = turn;
  c.fillRect(CX - outer, CY - outer, outer * 2, outer * 2);
  c.restore();
};
// Grooves across a plate, each with a lit edge.
const seams = (
  c: Ink,
  inner: number,
  outer: number,
  count: number,
  offset: number,
) => {
  for (let i = 0; i < count; i++) {
    const angle = offset + (i * 360) / count;
    const [ax, ay] = around(inner, angle);
    const [bx, by] = around(outer, angle);
    line(c, ax, ay, bx, by, SEAM, 0.5, 0.75);
    line(c, ax + 0.9, ay + 0.9, bx + 0.9, by + 0.9, WHITE, 0.4, 0.9);
  }
};
const screw = (c: Ink, [x, y]: Point, r: number) => {
  circle(c, x, y, r);
  c.fillStyle = "#d6d3d1";
  c.fill();
  stroke(c, SEAM, 0.4, 0.8);
  line(c, x - r * 0.6, y - r * 0.4, x + r * 0.6, y + r * 0.4, SEAM, 0.5, 0.9);
};

// Fine speckle over the ground, so the well stays crisp at full size.
export function grain(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d");
  if (!c) throw new Error("2d canvas context unavailable for the grain");
  const random = rng(11);
  for (let i = 0; i < 60_000; i++) {
    const shade = random() < 0.5 ? "0,0,0" : "255,255,255";
    c.fillStyle = `rgba(${shade},${0.08 + random() * 0.3})`;
    const size = 0.8 + random() * 1.2;
    c.fillRect(random() * canvas.width, random() * canvas.height, size, size);
  }
}

// Fine lines on the lowest plate.
export function baseLines(c: Ink) {
  ring(c, 181, SEAM, 0.6, 0.8);
  ticks(c, 176.5, 180, 360, SEAM, 0.3, 0.6, 10);
  line(c, 106, 66, 122, 86, SEAM, 0.5, 0.7);
  line(c, 111, 63, 127, 83, SEAM, 0.5, 0.7);
  line(c, 102, 74, 116, 91, SEAM, 0.4, 0.6);
  for (let i = 0; i < 9; i++)
    line(c, 168 + i * 3, 46, 168 + i * 3, 52, SEAM, 0.5, 0.6);
}

export function rimLines(c: Ink) {
  sheen(c, 152, 176, 200, 0.5);
  ring(c, 170, SEAM, 0.6, 0.35);
  ring(c, 154, SEAM, 0.3, 0.6, [1.2, 1.8]);
  ticks(c, 150.5, 152.5, 180, SEAM, 0.35, 0.7);
  seams(c, 152, 176, 14, 8);
  for (const angle of SCREWS_ON_RIM) screw(c, around(163, angle), 2);
  bent(c, "GPU PRICE SOURCES", 175.5, 220, 4.2, SEAM, 1, true);
  bent(c, "CMI · 10,000 BPS", 170, 88, 4.4, SEAM, 1);
  ring(c, 10, SEAM, 0.4, 0.6, [], 0, 360, [215, 66]);
  ring(c, 6, SEAM, 0.4, 0.5, [1, 1.5], 0, 360, [215, 66]);
}

export function bezelLines(c: Ink) {
  sheen(c, 128, 150, 30, 0.55);
  seams(c, 128, 150, 10, 22);
  ticks(c, 129, 132, 260, SEAM, 0.3, 0.8, 10);
  ring(c, 148, SEAM, 0.4, 0.55, [1.2, 1.6]);
  ring(c, 150, SEAM, 0.5, 0.8);
  for (let i = 0; i < 10; i++) screw(c, around(141, i * 36 + 8), 2.4);
  text(c, "3 OPERATORS", 208, 357, 4, {
    colour: DARK,
    weight: 700,
    align: "center",
    spacing: 0.5,
  });
  bent(c, "HOURLY PRINT · UTC", 144.5, 77, 3.8, DARK, 0.85);
  line(c, 413, 110, 440, 136, "#b72848", 0.6, 0.9);
}

// Marks on the operator buttons, which stand above the bezel lines.
export function operatorMarks(c: Ink) {
  OPERATORS.forEach(([x, y], i) => {
    ring(c, 3.6, i === 1 ? WHITE : DARK, 0.7, 0.9, [], 0, 360, [x, y]);
    ring(c, 1.2, i === 1 ? WHITE : DARK, 0.7, 1, [], 0, 360, [x, y]);
  });
}

// Words on the burgundy accent of the lower right.
export const accentText = (c: Ink) =>
  bent(c, "GRI · USD / GPU-HR", 167.5, 35, 4.4, WHITE, 1);

const crosshair = (c: Ink) => {
  line(c, CX, CY - 130, CX, CY + 130, WHITE, 0.8, 0.85);
  line(c, CX - 130, CY, CX + 130, CY, WHITE, 0.6, 0.7);
  for (const angle of [45, 135, 225, 315])
    line(c, CX, CY, ...around(130, angle), WHITE, 0.4, 0.55, [1, 2]);
};

// The instrument lines of one step of the well, kept inside its radii.
export type Level = {
  z: number;
  inner: number;
  outer: number;
  paint: (c: Ink) => void;
};

const step = (
  z: number,
  inner: number,
  outer: number,
  paint: (c: Ink) => void,
): Level => ({
  z,
  inner,
  outer,
  paint: (c) => {
    clip(c, inner, outer);
    crosshair(c);
    paint(c);
  },
});

export const LEVELS: Level[] = [
  step(14.3, 100, 118, (c) => {
    ticks(c, 112, 115.5, 360, WHITE, 0.3, 0.85, 10);
    ticks(c, 101, 103, 180, WHITE, 0.35, 0.7);
    ring(c, 117.5, WHITE, 0.9, 0.9);
    ring(c, 100.5, WHITE, 1.2, 0.9);
    ring(c, 108, WHITE, 0.4, 0.6, [1.4, 2]);
    for (let i = 0; i < 24; i++) {
      const [x, y] = around(107, i * 15);
      c.save();
      c.translate(x, y);
      c.rotate((i * 15 + 90) * DEGREE);
      text(c, String(i).padStart(2, "0"), 0, 0, 2.8, {
        weight: 600,
        align: "center",
        spacing: 0.4,
        alpha: 0.75,
      });
      c.restore();
    }
    ring(c, 109, ROSE, 3, 0.95, [], 130, 165);
  }),
  step(11.8, 76, 100, (c) => {
    ticks(c, 94, 97.5, 240, WHITE, 0.3, 0.85, 6);
    ring(c, 99.5, WHITE, 1, 0.9);
    ring(c, 76.5, WHITE, 1, 0.9);
    ring(c, 85, WHITE, 0.4, 0.6, [1.2, 1.8]);
    ring(c, 93, ROSE, 2, 0.95, [], 300, 380);
    line(c, CX - 18, CY - 18, CX - 100, CY - 100, WHITE, 0.9, 0.9);
    triangle(c, [CX - 102, CY - 102], [CX - 90, CY - 100], [CX - 100, CY - 90]);
  }),
  step(9.3, 52, 76, (c) => {
    ticks(c, 70, 73, 120, WHITE, 0.35, 0.85, 6);
    ring(c, 75.5, WHITE, 0.9, 0.9);
    ring(c, 52.5, WHITE, 1, 0.9);
    ring(c, 56, WHITE, 0.4, 0.6, [1.2, 1.8]);
    line(c, CX + 18, CY + 18, CX + 75, CY + 75, ROSE, 0.9, 0.95);
    ring(c, 69, WHITE, 1.4, 0.8, [], 230, 300);
  }),
  step(7.3, 30, 52, (c) => {
    ticks(c, 46, 49, 72, WHITE, 0.4, 0.85, 6);
    ring(c, 51, WHITE, 0.8, 0.9);
    ring(c, 31, WHITE, 0.8, 0.9);
    ring(c, 46, ROSE, 1.6, 0.9, [], 40, 120);
    for (const angle of [0, 90, 180, 270]) {
      const [x, y] = around(40, angle);
      circle(c, x, y, 1.4);
      c.fillStyle = WHITE;
      c.fill();
    }
  }),
];

export function hubLines(c: Ink) {
  ticks(c, 18, 20.5, 48, WHITE, 0.4, 0.8, 4);
  ring(c, 22, WHITE, 0.4, 0.7, [1, 1.6]);
  c.beginPath();
  c.rect(CX - 6, CY - 6, 12, 12);
  stroke(c, WHITE, 0.7);
}

export function hubLabels(c: Ink) {
  text(c, "GRI", 300.5, 196, 5.4, { weight: 700, align: "center" });
  line(c, CX + 8, CY - 8, 291, 196, WHITE, 0.5, 0.8);
  ring(c, 2.4, WHITE, 0.6, 0.9, [], 0, 360, [238, 262]);
  ring(c, 2.4, WHITE, 0.6, 0.9, [], 0, 360, [330, 262]);
  line(c, CX - 10, CY + 12, 190, 330, WHITE, 0.5, 0.6, [1, 2]);
}

// The two spinning rings, drawn around the hub.
export function outerSpinner(c: Ink) {
  ticks(c, 104, 106, 120, WHITE, 0.5, 0.8, 10);
  ring(c, 111, WHITE, 2.6, 0.9, [], 220, 290);
  ring(c, 113.5, ROSE, 1.2, 0.9, [], 60, 110);
}

export function innerSpinner(c: Ink) {
  ticks(c, 66, 68.5, 72, WHITE, 0.5, 0.8, 6);
  ring(c, 72, WHITE, 1.8, 0.9, [], 30, 100);
  ring(c, 72, ROSE, 1.8, 0.95, [], 220, 280);
}

// The glass pane that scans the well, around the origin.
export const PANE = [...arc([0, 0], 116, 95, 235), ...arc([0, 0], 18, 235, 95)];

export function titleTab(c: Ink) {
  line(c, 276, 76, 276, 116, DARK, 0.9, 0.9);
  text(c, "GRI", 284, 96, 30, { colour: DARK, weight: 400, spacing: -1 });
  c.fillStyle = WINE;
  c.fillRect(285, 106.4, 16, 2.4);
  text(c, "HOURLY · UTC", 305, 107.6, 4, {
    colour: WINE,
    weight: 700,
    spacing: 0.5,
  });
}

export function filterTag(c: Ink) {
  text(c, "OUTLIER FILTER", 135, 195.6, 4.8, { weight: 700, spacing: 0.5 });
  text(c, "3 × MAX(1.4826 MAD, 1% m)", 135, 202.6, 4.2, {
    weight: 600,
    spacing: 0.2,
  });
}

export function minimumPill(c: Ink) {
  text(c, "N ≥ 5", 317, 304.8, 7.5, {
    colour: DARK,
    weight: 700,
    align: "center",
    spacing: 0.3,
  });
}

export function medianCard(c: Ink) {
  const pink = "#ecd3d9";
  text(c, "MEDIAN · GRI", 373, 144, 4.6, { weight: 700, spacing: 0.6 });
  text(c, "OUTLIERS ARE DROPPED", 372, 160, 4, { colour: pink, spacing: 0.4 });
  text(c, "AT LEAST 5 VALID SOURCES", 372, 167, 4, {
    colour: pink,
    spacing: 0.4,
  });
  path(
    c,
    [
      [447, 155],
      [461, 155],
      [461, 169],
      [447, 169],
    ],
    true,
  );
  stroke(c, WHITE, 0.6, 0.8);
  line(c, 450, 166, 458, 158, ROSE, 0.9);
  line(c, 450, 158, 458, 166, WHITE, 0.5, 0.7);
  for (let i = 0; i < 22; i++)
    line(
      c,
      372 + i * 2.2,
      172,
      372 + i * 2.2,
      i % 4 ? 173.6 : 175.2,
      WHITE,
      0.4,
      0.6,
    );
  text(c, "Median", 371, 187, 20, {
    colour: "#e4607e",
    spacing: -0.4,
  });
  line(c, 372, 198, 462, 198, ROSE, 0.4, 0.8);
  text(c, "SCHEMATIC", 462, 203.2, 3.6, {
    weight: 700,
    align: "right",
    spacing: 0.6,
    alpha: 0.75,
  });
}
