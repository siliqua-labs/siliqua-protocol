// Layout and canvas textures of the oracle instrument. Positions are "design pixels": x right,
// y down, with the centre of the ring assembly at CENTRE.
import { rng } from "../../lib/rng";
import { canvas2d } from "./scenes";

export type Point = [number, number];

export const BURGUNDY = "#a3193f";
const INK = "#0d0f14";
const FONT = "ui-sans-serif,system-ui,sans-serif";
const TAU = Math.PI * 2;

export const CENTRE: Point = [275, 330];

export const OUTLINE: Point[] = [
  [122, 157],
  [250, 157],
  [258, 161],
  [350, 161],
  [358, 157],
  [447, 157],
  [466, 170],
  [466, 181],
  [520, 245],
  [524, 262],
  [501, 290],
  [481, 292],
  [478, 301],
  [447, 357],
  [447, 372],
  [406, 425],
  [404, 445],
  [385, 477],
  [385, 487],
  [348, 540],
  [330, 545],
  [224, 545],
  [210, 526],
  [196, 506],
  [140, 419],
  [130, 397],
  [104, 381],
  [96, 362],
  [45, 263],
  [42, 245],
  [68, 212],
  [78, 208],
  [101, 177],
];

// Dark modules that stick out from under the white plate.
export const MODULES: Point[][] = [
  [
    [262, 147],
    [342, 147],
    [352, 163],
    [253, 163],
  ],
  [
    [138, 150],
    [190, 150],
    [194, 160],
    [134, 160],
  ],
  [
    [62, 222],
    [88, 194],
    [100, 202],
    [72, 234],
  ],
  [
    [470, 186],
    [496, 216],
    [486, 226],
    [460, 196],
  ],
  [
    [400, 398],
    [448, 340],
    [466, 297],
    [486, 292],
    [462, 357],
    [412, 424],
  ],
  [
    [146, 459],
    [170, 448],
    [220, 520],
    [218, 540],
    [200, 541],
    [145, 472],
  ],
  [
    [296, 538],
    [340, 538],
    [332, 556],
    [304, 556],
  ],
  [
    [380, 462],
    [402, 446],
    [394, 492],
    [374, 506],
  ],
];

// Raised panels on the plate.
export const PANELS: Point[][] = [
  [
    [112, 180],
    [150, 166],
    [222, 166],
    [196, 198],
    [152, 232],
    [124, 272],
    [100, 272],
    [76, 250],
    [80, 224],
  ],
  [
    [356, 168],
    [441, 168],
    [498, 248],
    [462, 260],
    [412, 260],
    [398, 232],
    [348, 186],
  ],
  [
    [442, 264],
    [516, 261],
    [499, 289],
    [446, 290],
  ],
  [
    [262, 484],
    [346, 484],
    [364, 498],
    [340, 537],
    [270, 537],
    [262, 524],
  ],
  [
    [106, 330],
    [130, 330],
    [168, 420],
    [150, 428],
    [108, 374],
  ],
];

// The recess in the lower left that shows terrain.
export const WINDOW: Point[] = [
  [192, 466],
  [228, 466],
  [256, 496],
  [256, 536],
  [226, 536],
  [192, 486],
];

// One signal path per operator, from the rim to the ring assembly.
export const TRACES: Point[][] = [
  [
    [88, 262],
    [102, 248],
    [128, 222],
    [150, 210],
    [186, 210],
    [204, 219],
  ],
  [
    [492, 252],
    [430, 252],
    [404, 226],
    [376, 226],
    [358, 229],
  ],
  [
    [336, 532],
    [336, 494],
    [320, 478],
    [316, 456],
  ],
  [
    [162, 430],
    [162, 412],
    [176, 396],
    [196, 386],
  ],
  [
    [434, 420],
    [418, 404],
    [398, 392],
    [372, 386],
  ],
];

// Area the decor canvas covers, in design pixels, and its resolution per pixel.
export const DECOR = { x: 20, y: 90, size: 512, scale: 4 };

export function rockCanvas(): HTMLCanvasElement {
  const [c, x] = canvas2d(512);
  const r = rng(7);
  x.fillStyle = "#6c6e73";
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * 300;
    const s = 1.5 + r() * r() * 24;
    const v = Math.floor(r() * 255);
    x.fillStyle = `rgba(${v},${v},${v},${0.14 + r() * 0.24})`;
    x.beginPath();
    x.ellipse(
      256 + Math.cos(a) * d,
      256 + Math.sin(a) * d,
      s,
      s * (0.25 + r()),
      r() * 3,
      0,
      TAU,
    );
    x.fill();
  }
  for (let i = 0; i < 90; i++) {
    x.strokeStyle = `rgba(0,0,0,${0.2 + r() * 0.25})`;
    x.lineWidth = 0.8 + r() * 2.5;
    x.beginPath();
    let px = r() * 512;
    let py = r() * 512;
    x.moveTo(px, py);
    for (let k = 0; k < 6; k++) {
      px += (r() - 0.5) * 80;
      py += (r() - 0.5) * 80;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  // Machined seams over the rock.
  x.strokeStyle = "rgba(255,255,255,.35)";
  x.lineWidth = 1.5;
  for (const radius of [92, 150, 214]) {
    for (let k = 0; k < 3; k++) {
      const from = r() * TAU;
      x.beginPath();
      x.arc(256, 256, radius, from, from + 0.7 + r());
      x.stroke();
    }
  }
  for (let i = 0; i < 70; i++) {
    x.fillStyle = r() < 0.5 ? "rgba(255,255,255,.55)" : "rgba(10,10,12,.6)";
    x.fillRect(r() * 512, r() * 512, 3 + r() * 14, 2 + r() * 5);
  }
  const shade = x.createRadialGradient(256, 256, 90, 256, 256, 262);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,.6)");
  x.fillStyle = shade;
  x.fillRect(0, 0, 512, 512);
  return c;
}

// Area the backdrop shadow covers, in design pixels.
export const SHADOW = { x: 283, y: 351, size: 620 };

// The plate's silhouette, blurred. The shape is drawn off the canvas so only its shadow
// lands on it; canvas filters are not available in every browser.
export function shadowCanvas(): HTMLCanvasElement {
  const [c, x] = canvas2d(512);
  const scale = 512 / SHADOW.size;
  x.shadowColor = "rgba(40,12,22,.42)";
  x.shadowBlur = 44;
  x.shadowOffsetX = 1024;
  x.beginPath();
  for (const [px, py] of OUTLINE)
    x.lineTo(
      (px - SHADOW.x) * scale + 256 - 1024,
      (py - SHADOW.y) * scale + 256,
    );
  x.fill();
  return c;
}

// Fading wedge of light that turns over the dome.
export function sweepCanvas(): HTMLCanvasElement {
  const [c, x] = canvas2d(512);
  const g = x.createConicGradient(0, 256, 256);
  g.addColorStop(0, "rgba(255,120,150,0)");
  g.addColorStop(0.78, "rgba(255,120,150,0)");
  g.addColorStop(0.995, "rgba(255,120,150,.6)");
  g.addColorStop(1, "rgba(255,255,255,.9)");
  x.fillStyle = g;
  x.beginPath();
  x.arc(256, 256, 256, 0, TAU);
  x.fill();
  return c;
}

// Hairlines, rulers and micro text printed on the plate.
export function decorCanvas(): HTMLCanvasElement {
  const { x: left, y: top, size, scale } = DECOR;
  const [c, x] = canvas2d(size * scale);
  const r = rng(11);
  const [cx, cy] = CENTRE;
  x.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);

  const path = (points: Point[], close = false) => {
    x.beginPath();
    for (const [px, py] of points) x.lineTo(px, py);
    if (close) x.closePath();
  };
  const stroke = (
    colour: string,
    width: number,
    alpha: number,
    dash: number[] = [],
  ) => {
    x.globalAlpha = alpha;
    x.strokeStyle = colour;
    x.lineWidth = width;
    x.setLineDash(dash);
    x.stroke();
    x.setLineDash([]);
    x.globalAlpha = 1;
  };
  const fill = (
    px: number,
    py: number,
    w: number,
    h: number,
    colour = INK,
    alpha = 0.7,
  ) => {
    x.globalAlpha = alpha;
    x.fillStyle = colour;
    x.fillRect(px, py, w, h);
    x.globalAlpha = 1;
  };
  const text = (
    value: string,
    px: number,
    py: number,
    height: number,
    {
      colour = INK,
      alpha = 0.7,
      align = "left" as CanvasTextAlign,
      weight = 500,
      angle = 0,
    } = {},
  ) => {
    x.save();
    x.translate(px, py);
    x.rotate(angle);
    x.globalAlpha = alpha;
    x.fillStyle = colour;
    x.font = `${weight} ${height}px ${FONT}`;
    x.textAlign = align;
    x.fillText(value, 0, 0);
    x.restore();
  };
  const inset = (factor: number): Point[] =>
    OUTLINE.map(([px, py]) => [
      cx + (px - cx) * factor,
      cy + (py - cy) * factor,
    ]);

  path(OUTLINE, true);
  x.clip();

  // Seams that follow the rim.
  path(inset(0.965), true);
  stroke(INK, 0.5, 0.45);
  path(inset(0.93), true);
  stroke(INK, 0.35, 0.3, [1, 2]);
  path(inset(0.965).slice(8, 16));
  stroke(BURGUNDY, 1.1, 0.9, [14, 60]);

  for (const panel of PANELS) {
    path(panel, true);
    stroke(INK, 0.5, 0.35);
  }

  for (const trace of TRACES) {
    path(trace);
    stroke(INK, 1.6, 0.18);
    path(trace);
    stroke(INK, 0.4, 0.65);
    for (const [px, py] of trace) {
      x.beginPath();
      x.arc(px, py, 1.3, 0, TAU);
      stroke(INK, 0.5, 0.8);
    }
    // A parallel hairline, as on a routed board.
    path(trace.map(([px, py]): Point => [px + 3, py + 4]));
    stroke(INK, 0.3, 0.4);
  }

  // Concentric arcs and rulers round the ring assembly.
  for (const [radius, from, to, colour, width, alpha] of [
    [136, 0, TAU, INK, 0.4, 0.35],
    [147, -2.5, -0.6, INK, 0.4, 0.5],
    [153, 0.5, 1.2, INK, 3, 0.18],
    [143, -1.22, -0.35, BURGUNDY, 1.8, 1],
    [158, 2.1, 2.5, INK, 0.4, 0.5],
    [141, 1.75, 2.35, BURGUNDY, 0.8, 0.9],
  ] as const) {
    x.beginPath();
    x.arc(cx, cy, radius, from, to);
    stroke(colour, width, alpha);
  }
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * TAU;
    const to = i % 10 ? 139 : 143;
    path([
      [cx + Math.cos(a) * 136, cy + Math.sin(a) * 136],
      [cx + Math.cos(a) * to, cy + Math.sin(a) * to],
    ]);
    stroke(INK, 0.4, 0.55);
  }
  for (let i = 0; i < 46; i++) {
    fill(226 + i * 2.4, 170, 0.6, i % 5 ? 3 : 6);
    fill(236 + i * 1.9, 478, 0.6, i % 5 ? 2 : 4, INK, 0.5);
  }

  // Dot grids.
  for (const [px, py, columns, rows] of [
    [212, 172, 14, 3],
    [366, 450, 6, 6],
    [116, 292, 5, 8],
    [470, 232, 6, 3],
    [354, 520, 5, 3],
  ] as const)
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < rows; j++)
        fill(px + i * 3.2, py + j * 3.2, 1, 1, INK, 0.55);

  // Outline pills and filled bars.
  for (const [px, py, w] of [
    [118, 232, 26],
    [128, 243, 18],
    [374, 176, 30],
    [384, 187, 20],
    [118, 412, 22],
    [356, 466, 24],
  ] as const) {
    x.beginPath();
    x.roundRect(px, py, w, 6, 3);
    stroke(INK, 0.5, 0.65);
    fill(px + 2, py + 2, w * 0.55, 2);
  }
  for (const [px, py, w] of [
    [300, 172, 22],
    [160, 178, 14],
    [458, 300, 12],
    [150, 440, 16],
  ] as const)
    fill(px, py, w, 2.4, BURGUNDY, 1);

  // Barcode and hatching.
  let bar = 346;
  while (bar < 378) {
    const w = r() < 0.5 ? 0.7 : 1.5;
    fill(bar, 505, w, 12, INK, 0.8);
    bar += w + 0.9;
  }
  for (let i = 0; i < 16; i++) {
    path([
      [398 + i * 3.4, 183],
      [393 + i * 3.4, 190],
    ]);
    stroke(INK, 1, 0.45);
    path([
      [92 + i * 2.6, 300 + i * 4.2],
      [98 + i * 2.6, 297 + i * 4.2],
    ]);
    stroke(INK, 0.6, 0.45);
  }

  // Registration crosses.
  for (let k = 0; k < 46; k++) {
    const px = 50 + r() * 470;
    const py = 160 + r() * 380;
    path([
      [px - 2.5, py],
      [px + 2.5, py],
    ]);
    stroke(INK, 0.4, 0.5);
    path([
      [px, py - 2.5],
      [px, py + 2.5],
    ]);
    stroke(INK, 0.4, 0.5);
  }

  text("CH", 508, 258, 21, { alpha: 0.2, align: "right", weight: 300 });
  text("×", 272, 514, 11, { colour: BURGUNDY, alpha: 1 });
  text("5", 283, 521, 31, { alpha: 0.55, weight: 300 });
  text("SIGNERS", 304, 520, 5.5);
  text("MEDIAN OF 5", 304, 512, 4, { alpha: 0.5 });
  for (let i = 0; i < 5; i++)
    text(`OP-0${i + 1}  EIP-712`, 150, 179 + i * 4.8, 4.4, { alpha: 0.65 });
  text("HOURLY SLOT", 150, 203, 4.4, { colour: BURGUNDY, alpha: 1 });
  text("SILIQUA ORACLE", 186, 172, 4.4, { weight: 700 });
  text("TOLERANCE BAND", 388, 442, 4, { angle: -0.95 });
  text("SIGN · FILTER · MEDIAN", 150, 386, 4, { angle: 1.02 });
  text("v1.0", 441, 190, 5, { colour: BURGUNDY, alpha: 1, weight: 700 });
  for (let i = 0; i < 7; i++)
    text(`0${i + 1}`, 205 + i * 22, 184, 3.4, { alpha: 0.45 });
  return c;
}

// Label on the dark tab at the top.
export function tabCanvas(): HTMLCanvasElement {
  const [c, x] = canvas2d(512, 96);
  x.fillStyle = "#15161a";
  x.fillRect(0, 0, 512, 96);
  x.fillStyle = "#fff";
  x.font = `600 44px ${FONT}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("ORACLE · 07", 256, 50);
  x.fillStyle = "#8d93a0";
  x.fillText("‹", 40, 46);
  x.fillText("›", 472, 46);
  x.fillStyle = BURGUNDY;
  x.fillRect(80, 30, 8, 36);
  x.fillRect(424, 30, 8, 36);
  return c;
}

// The name flag; its right edge is slanted and the canvas is clear beyond it.
export function tagCanvas(): HTMLCanvasElement {
  const [c, x] = canvas2d(560, 160);
  x.fillStyle = BURGUNDY;
  x.beginPath();
  x.moveTo(0, 0);
  x.lineTo(560, 0);
  x.lineTo(500, 160);
  x.lineTo(0, 160);
  x.fill();
  x.fillStyle = "rgba(255,255,255,.55)";
  x.font = `500 24px ${FONT}`;
  x.fillText("Nº", 22, 46);
  x.fillStyle = "#fff";
  x.font = `600 28px ${FONT}`;
  x.fillText("OP×5", 22, 128);
  x.fillRect(112, 22, 2, 116);
  x.font = `500 112px ${FONT}`;
  x.fillText("Oracle", 138, 118);
  x.fillStyle = "rgba(255,255,255,.35)";
  for (let i = 0; i < 9; i++) x.fillRect(22 + i * 8, 66, i % 3 ? 3 : 5, 12);
  return c;
}

// One operator's row. `deviation` is in percent of the median; 1 or more is dropped.
export function drawRow(
  x: CanvasRenderingContext2D,
  index: number,
  deviation: number,
  active: boolean,
) {
  const out = Math.abs(deviation) >= 1;
  const filled = active && !out;
  x.clearRect(0, 0, 520, 80);
  x.fillStyle = out ? INK : filled ? BURGUNDY : "rgba(255,255,255,.93)";
  x.fillRect(0, 0, 520, 80);
  x.fillStyle = out ? "#8d93a0" : BURGUNDY;
  x.fillRect(0, 0, 10, 80);
  const strong = out || filled ? "#fff" : INK;
  x.textBaseline = "middle";
  x.textAlign = "left";
  x.fillStyle = strong;
  x.font = `600 36px ${FONT}`;
  x.fillText(`Operator 0${index + 1}`, 32, 43);
  x.textAlign = "right";
  x.fillText(
    out ? "DROPPED" : `${deviation >= 0 ? "+" : ""}${deviation.toFixed(2)}%`,
    500,
    43,
  );
  // Gauge of how much of the tolerance is used.
  x.fillStyle = out || filled ? "rgba(255,255,255,.3)" : "#d9dce2";
  x.fillRect(32, 68, 468, 4);
  x.fillStyle = out || filled ? "#fff" : BURGUNDY;
  x.fillRect(32, 68, 468 * Math.min(1, Math.abs(deviation)), 4);
}
