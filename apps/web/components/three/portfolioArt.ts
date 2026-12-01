// Flat drawings and outlines of the portfolio panel, in the pixels of its square layout.
import {
  circle,
  dot,
  INK,
  type Ink,
  type Point,
  path,
  rounded,
  stroke,
  text,
  triangle,
} from "./panel";

export const SIZE = 564;
export const CENTRE: Point = [285, 298];
export const WINE = "#7a1230";

// The white plate, the two black pieces under it and the black header on it.
export const PLATE: Point[] = [
  [78, 128],
  [470, 128],
  [470, 434],
  [368, 434],
  [254, 320],
  [230, 310],
  [82, 162],
];
export const BAND: Point[] = [
  [199, 287],
  [232, 318],
  [296, 383],
  [296, 397],
  [201, 302],
];
export const BASE: Point[] = [
  [294, 364],
  [370, 437],
  [447, 437],
  [447, 463],
  [441, 467],
  [299, 467],
  [297, 396],
];
export const HEADER: Point[] = [
  [102, 136],
  [202, 136],
  [231, 166],
  [89, 166],
  [88, 150],
];
// The name pill, the wedge under it and the screen tile with its cut corner.
export const PILL: Point[] = [
  [364, 354],
  [395, 387],
  [508, 386],
  [514, 380],
  [514, 360],
  [509, 354],
];
export const WEDGE: Point[] = [
  [398, 389],
  [440, 389],
  [433, 400],
  [409, 400],
];
export const TILE: Point[] = [
  [310, 168],
  [352, 168],
  [427, 243],
  [427, 314],
  [310, 314],
];
export const TILE_CENTRE: Point = [368, 241];

export const scaled = (points: Point[], [cx, cy]: Point, factor: number) =>
  points.map(
    ([x, y]): Point => [cx + (x - cx) * factor, cy + (y - cy) * factor],
  );

// Routes that signals run along, on the frame around the plate.
export const CIRCUITS: Point[][] = [
  [
    [62, 184],
    [62, 124],
    [68, 118],
    [452, 118],
    [470, 128],
  ],
  [
    [196, 336],
    [68, 207],
    [56, 183],
  ],
  [
    [471, 214],
    [480, 218],
    [504, 218],
  ],
  [
    [440, 484],
    [300, 484],
  ],
];

const line = (
  c: Ink,
  points: Point[],
  width = 0.5,
  alpha = 0.6,
  dash: number[] = [],
  colour = INK,
) => {
  path(c, points);
  stroke(c, colour, width, alpha, dash);
};
const ring = (c: Ink, x: number, y: number, r: number, alpha = 0.6) => {
  circle(c, x, y, r);
  stroke(c, INK, 0.5, alpha);
};
const target = (c: Ink, x: number, y: number, r: number) => {
  ring(c, x, y, r, 0.8);
  dot(c, x, y, r * 0.25, INK);
};
// A square with a line across it.
const crossed = (c: Ink, x: number, y: number, side: number) => {
  c.globalAlpha = 0.6;
  c.strokeStyle = INK;
  c.lineWidth = 0.5;
  c.strokeRect(x, y, side, side);
  c.globalAlpha = 1;
  line(c, [
    [x, y + side],
    [x + side, y],
  ]);
};

// The frame, the rail around the top left corner and the marks outside the plate.
export function outerLines(c: Ink) {
  for (const circuit of CIRCUITS) line(c, circuit, 0.6, 0.7);
  line(
    c,
    [
      [52, 196],
      [52, 118],
      [55, 110],
      [64, 105],
      [250, 105],
    ],
    3.2,
    1,
    [],
    "#c9ccd2",
  );
  line(
    c,
    [
      [52, 196],
      [52, 118],
      [55, 110],
      [64, 105],
      [250, 105],
    ],
    0.5,
    0.45,
  );
  for (const [x, y] of [
    [52, 196],
    [52, 150],
    [92, 105],
    [250, 105],
  ] as const) {
    dot(c, x, y, 3, "#fff");
    ring(c, x, y, 3, 0.8);
    dot(c, x, y, 1.1, WINE);
  }
  // Barcode above the plate, between the screws.
  c.fillStyle = INK;
  let x = 274;
  for (const width of [2, 1, 1, 3, 1, 2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 2]) {
    c.fillRect(x, 103, width, 10);
    x += width + 1.1;
  }
  line(
    c,
    [
      [70, 186],
      [70, 200],
      [196, 326],
    ],
    0.4,
    0.35,
    [2, 3],
  );
  for (let i = 0; i < 4; i++)
    line(
      c,
      [
        [62, 170 + i * 6],
        [66, 170 + i * 6],
      ],
      0.8,
      0.6,
    );
  c.fillStyle = INK;
  c.globalAlpha = 0.45;
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 3; j++) c.fillRect(475 + j * 7, 150 + i * 9, 1.2, 1.2);
  c.globalAlpha = 1;
  for (let i = 0; i < 9; i++)
    line(c, [
      [476, 354 + i * 5],
      [i % 4 ? 480 : 485, 354 + i * 5],
    ]);
  line(
    c,
    [
      [300, 478],
      [440, 478],
    ],
    0.4,
    0.4,
    [1.5, 3],
  );
  for (const [cx, cy] of [
    [196, 336],
    [440, 484],
    [300, 484],
  ] as const)
    target(c, cx, cy, 3);
}

// Everything printed on the plate.
export function plateLines(c: Ink) {
  path(c, rounded(scaled(PLATE, [275, 280], 0.972), 6), true);
  stroke(c, INK, 0.5, 0.3);

  // The frame around the mark and the rules beside it.
  c.globalAlpha = 0.7;
  c.strokeStyle = INK;
  c.lineWidth = 0.5;
  c.strokeRect(187, 184, 38, 40);
  c.globalAlpha = 1;
  line(c, [
    [187, 224],
    [225, 184],
  ]);
  line(c, [
    [122, 181],
    [148, 181],
    [148, 192],
  ]);
  c.fillStyle = WINE;
  c.fillRect(131, 185, 20, 3.2);
  line(
    c,
    [
      [108, 208],
      [200, 282],
    ],
    0.4,
    0.4,
  );
  line(
    c,
    [
      [120, 196],
      [196, 262],
    ],
    0.9,
    0.35,
    [0.9, 3],
  );
  c.save();
  c.translate(124, 190);
  c.rotate(Math.PI / 4);
  text(c, "xxxxOxx", 0, 0, 6, {
    colour: INK,
    weight: 600,
    spacing: 1.6,
    alpha: 0.65,
  });
  c.restore();
  target(c, 210, 273, 6.5);
  const note = { colour: INK, spacing: 0.3 };
  text(c, "claim / refund", 220, 268, 4, { ...note, weight: 700, alpha: 0.7 });
  text(c, "per wallet", 220, 273.5, 3.6, { ...note, alpha: 0.5 });
  line(
    c,
    [
      [198, 312],
      [262, 378],
    ],
    0.4,
    0.4,
  );
  line(
    c,
    [
      [214, 294],
      [270, 350],
    ],
    0.3,
    0.3,
  );

  // The three outcomes, counted under the mark.
  text(c, "03", 270, 291, 27, { colour: INK, weight: 300, align: "center" });
  text(c, "OPEN · SETTLED · VOID", 272, 309, 4, {
    colour: INK,
    weight: 700,
    align: "center",
    spacing: 0.5,
    alpha: 0.7,
  });

  // Name and rule above the tile.
  text(c, "PORTFOLIO", 262, 150, 7, { colour: INK, weight: 700, spacing: 1 });
  c.fillStyle = WINE;
  c.fillRect(262, 156, 14, 1.6);

  // Boxed note on void markets.
  c.globalAlpha = 0.55;
  c.strokeStyle = INK;
  c.lineWidth = 0.5;
  c.strokeRect(366, 131, 100, 17);
  c.globalAlpha = 1;
  triangle(c, [375, 134], [381, 145], [369, 145], INK);
  text(c, "!", 375, 142, 6, { weight: 800, align: "center" });
  const warning = { colour: INK, weight: 700, spacing: 0.1, alpha: 0.8 };
  text(c, "Void markets refund", 385, 136.5, 5.2, warning);
  text(c, "every stake in full", 385, 143.5, 5.2, warning);

  // Marks on the right edge.
  line(
    c,
    [
      [304, 330],
      [304, 360],
    ],
    0.4,
    0.4,
  );
  ring(c, 304, 340, 2);
  for (let i = 0; i < 3; i++) crossed(c, 454, 182 + i * 15, 8);
  crossed(c, 446, 290, 14);
  target(c, 452, 322, 5);
  line(
    c,
    [
      [445, 238],
      [461, 238],
      [461, 272],
    ],
    0.4,
    0.5,
  );
  target(c, 245, 304, 3);
}

// Grey diagonal stripes beside the foot of the plate.
export function footHatch(c: Ink) {
  c.save();
  c.beginPath();
  c.rect(386, 404, 78, 24);
  c.clip();
  for (let x = 360; x < 500; x += 8.5)
    line(
      c,
      [
        [x, 432],
        [x + 30, 400],
      ],
      3,
      1,
      [],
      "#c9ccd2",
    );
  c.restore();
  for (let i = 0; i < 3; i++)
    line(
      c,
      [
        [370 + i * 6, 410 + i * 2],
        [382 + i * 6, 424 + i * 2],
      ],
      0.4,
      0.5,
    );
}

export function headerFace(c: Ink) {
  c.strokeStyle = "#fff";
  c.lineWidth = 0.8;
  // An open ledger.
  path(
    c,
    [
      [97, 143],
      [104, 145],
      [111, 143],
      [111, 154],
      [104, 156],
      [97, 154],
    ],
    true,
  );
  c.moveTo(104, 145);
  c.lineTo(104, 156);
  c.stroke();
  text(c, "∞", 142, 146, 17, { weight: 300, align: "center" });
  circle(c, 171, 146, 6.5);
  stroke(c, "#fff", 0.6);
  for (const x of [120, 158])
    line(
      c,
      [
        [x, 141],
        [x, 152],
      ],
      0.4,
      0.5,
      [],
      "#fff",
    );
  text(c, "03", 192, 146, 10, { weight: 700, align: "center" });
  line(
    c,
    [
      [96, 156.5],
      [214, 156.5],
    ],
    0.4,
    0.5,
    [],
    "#fff",
  );
  text(c, "Open, settled or void", 98, 161.5, 5, {
    colour: "#d4d7dd",
    spacing: 0.3,
  });
}

// Rings around the two screws at the top edge.
export function screwRings(c: Ink) {
  for (const x of [250, 348]) {
    ring(c, x, 131, 14, 0.55);
    ring(c, x, 131, 8.5, 0.55);
  }
}

// The shine and the two small icons on the screen tile.
export function tileGlass(c: Ink) {
  const shine = c.createLinearGradient(310, 168, 427, 314);
  shine.addColorStop(0, "rgba(255,255,255,.24)");
  shine.addColorStop(0.4, "rgba(255,255,255,0)");
  shine.addColorStop(1, "rgba(255,255,255,.07)");
  path(c, rounded(TILE, 8), true);
  c.fillStyle = shine;
  c.fill();
  stroke(c, "#fff", 0.6, 0.55);
  // A light patch keeps the dark arrow readable on the moving screen.
  dot(c, 405, 211, 14, "rgba(255,255,255,.86)");
  line(
    c,
    [
      [398, 218],
      [412, 204],
    ],
    1.4,
    1,
  );
  line(
    c,
    [
      [401, 204],
      [412, 204],
      [412, 215],
    ],
    1.4,
    1,
  );
  c.strokeStyle = "#fff";
  c.lineWidth = 0.5;
  c.strokeRect(320, 297, 8, 8);
  line(
    c,
    [
      [321, 304],
      [327, 298],
    ],
    0.5,
    1,
    [],
    "#fff",
  );
  text(c, "SETTLE · CLAIM", 334, 301.5, 4.6, { weight: 700, spacing: 0.6 });
}

export function bookRing(c: Ink) {
  ring(c, 337, 372, 10.5);
  c.strokeStyle = INK;
  c.lineWidth = 0.8;
  c.strokeRect(333, 367, 8, 10);
  for (const y of [370, 373])
    line(
      c,
      [
        [335, y],
        [339, y],
      ],
      0.8,
      1,
    );
}

export function pillFace(c: Ink) {
  text(c, "Portfolio", 398, 371.5, 19, { weight: 700, spacing: -0.2 });
  c.fillStyle = "#fff";
  c.globalAlpha = 0.6;
  c.fillRect(380, 359, 14, 0.6);
  // An irregular dot block, deliberately not a readable code.
  c.globalAlpha = 0.9;
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 4; j++)
      if ((i * 7 + j * 5) % 6 < 3)
        c.fillRect(486 + i * 4.4, 364 + j * 4.4, 3, 3);
  c.globalAlpha = 1;
}

export function baseLines(c: Ink) {
  const hair = (points: Point[]) => line(c, points, 0.4, 0.5, [], "#fff");
  hair([
    [312, 392],
    [312, 458],
    [362, 458],
  ]);
  hair([
    [378, 446],
    [420, 446],
    [440, 462],
  ]);
  hair([
    [307, 378],
    [372, 442],
  ]);
  c.strokeStyle = "#fff";
  c.globalAlpha = 0.6;
  c.lineWidth = 0.5;
  c.strokeRect(318, 428, 30, 22);
  c.globalAlpha = 1;
  hair([
    [318, 428],
    [348, 450],
  ]);
  hair([
    [348, 428],
    [318, 450],
  ]);
  text(c, "EVERY STAKE ON CHAIN", 358, 453, 4.4, {
    weight: 600,
    spacing: 0.8,
    alpha: 0.75,
  });
}
