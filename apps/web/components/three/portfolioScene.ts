// The portfolio as a layered panel: a screen under glass, two rows of dots for the YES and
// NO sides and the note that a void market refunds every stake. After
// docs/references/siliqua-portfolio-hero-v3.html. It shows no wallet data.
import type * as THREE from "three";
import { ease, type SceneDef } from "./mount";
import {
  type Floating,
  type Ink,
  type Point,
  panel,
  rounded,
  route,
  shadow,
  sway,
} from "./panel";
import * as art from "./portfolioArt";

// Height of the surface the parts stand on.
const Z = 11;
const DOTS = 8;
// Width of the scrolling hatch and the distance between its stripes.
const HATCH = 108;
const STRIPE = 9;

type Pulse = { mesh: THREE.Mesh; at: (distance: number) => Point };

type PortfolioState = {
  world: THREE.Group;
  floating: Floating;
  liquid: THREE.ShaderMaterial;
  needle: THREE.Object3D;
  slots: THREE.Object3D[];
  bead: THREE.Object3D;
  hatch: THREE.Texture;
  yes: THREE.Mesh[];
  no: THREE.Mesh[];
  arrows: THREE.Mesh[];
  blocks: THREE.Mesh[];
  pulses: Pulse[];
  blinkers: THREE.Object3D[];
  colours: Record<"yes" | "no" | "idle", THREE.Material>;
};

export const portfolioScene: SceneDef<PortfolioState> = {
  aspect: 1,
  fill: true,
  room: true,
  camera: { position: [0, 0, 14.6], lookAt: [0, 0, 0] },
  build(T, scene, track, key, redraw) {
    const kit = panel(T, scene, track, key, {
      size: art.SIZE,
      centre: art.CENTRE,
      depth: 1.2,
    });
    const { world, board, put, slab, outlined, pad } = kit;
    const { disc, decal, sheet, float, floating, lambert } = kit;
    const { black, white, pale, grey, burgundy, dark, light } = kit.materials;
    const wine = [lambert(0x7a1230), lambert(0x55091f)];

    // A card painted in layout pixels, centred on a layout point.
    const card = (
      x: number,
      y: number,
      w: number,
      h: number,
      z: number,
      paint: (c: Ink) => void,
      sharpness = 6,
    ) =>
      decal(
        x,
        y,
        w,
        h,
        0,
        z,
        (c) => {
          c.translate(w / 2 - x, h / 2 - y);
          paint(c);
        },
        sharpness,
      );

    // The thin shadow far behind the whole panel, then the closer one under it.
    sheet(
      -26,
      (c) =>
        shadow(c, [art.PLATE, art.BASE], {
          x: 24,
          y: 34,
          blur: 34,
          alpha: 0.36,
          scale: 2,
        }),
      2,
    );
    sheet(
      -3,
      (c) =>
        shadow(c, [rounded(art.PLATE, 8), art.BAND, art.BASE, art.HEADER], {
          x: 3,
          y: 6,
          blur: 9,
          alpha: 0.22,
          scale: 3,
        }),
      3,
    );
    sheet(-1.5, art.outerLines, 4);

    // The plate and the black pieces under it.
    slab(rounded(art.BAND, 3), 1, 5);
    slab(rounded(art.BASE, 6), 1, 5);
    outlined(slab(rounded(art.PLATE, 8), 0, 8, light, 1.5));
    sheet(Z + 0.1, art.plateLines, 4);
    card(372, 424, 160, 100, 7.9, art.baseLines);
    card(420, 416, 110, 40, Z + 0.3, art.footHatch);

    // Header.
    slab(rounded(art.HEADER, 4), Z, 4, dark);
    card(160, 151, 150, 34, Z + 6, art.headerFace, 8);
    const needle = put(new T.Group(), 171, 146, Z + 6.4);
    const hand = new T.Mesh(new T.BoxGeometry(0.9, 5, 0.6), burgundy);
    hand.position.y = 2.4;
    needle.add(hand);

    // Two screws joined by a pipe that carries a bead.
    const pipe = new T.CylinderGeometry(2.4, 2.4, 74, 20).rotateZ(Math.PI / 2);
    put(new T.Mesh(pipe, grey), 299, 131, Z + 1);
    const bead = disc(266, 131, 3.6, Z + 2, 3, burgundy);
    const slots = [250, 348].map((x) => {
      disc(x, 131, 11.5, Z, 3, white);
      disc(x, 131, 6, Z + 3, 1, pale);
      disc(x, 131, 4.5, Z + 4, 3, burgundy);
      return put(
        new T.Mesh(new T.BoxGeometry(7, 1.4, 0.6), white),
        x,
        131,
        Z + 7.4,
      );
    });
    card(299, 131, 134, 32, Z + 3.4, art.screwRings);

    // Four capsules above the cut corner of the tile.
    for (let i = 0; i < 4; i++) {
      const x = 432 + i * 9;
      pad(x, 166, 6.5, 22, 3.2, 0, Z, 3, i % 2 ? light : dark);
      disc(x, 160 + (i % 3) * 5, 1.6, Z + 4, 1.2, i % 2 ? black : white);
    }

    // The screen tile: grey frame, white bed, moving screen and glass.
    card(
      385,
      260,
      180,
      200,
      Z + 0.25,
      (c) =>
        shadow(c, [rounded(art.scaled(art.TILE, art.TILE_CENTRE, 1.06), 10)], {
          x: 9,
          y: 13,
          blur: 11,
          alpha: 0.38,
          scale: 3,
        }),
      3,
    );
    const frame = outlined(
      slab(rounded(art.scaled(art.TILE, art.TILE_CENTRE, 1.07), 11), Z, 3, [
        pale,
        grey,
      ]),
    );
    const bed = outlined(
      slab(
        rounded(art.scaled(art.TILE, art.TILE_CENTRE, 1.02), 9),
        Z + 3,
        3,
        light,
      ),
    );
    const face = new T.ShapeGeometry(
      new T.Shape(rounded(art.TILE, 8).map(([x, y]) => new T.Vector2(x, -y))),
      24,
    );
    const corners = face.getAttribute("position");
    const uv = face.getAttribute("uv");
    const [cx, cy] = art.TILE_CENTRE;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (corners.getX(i) - cx) / 130, (corners.getY(i) + cy) / 130);
    const liquid = kit.liquid(2.3);
    const screen = new T.Mesh(face, liquid);
    screen.position.z = Z + 8.2;
    board.add(screen);
    const glass = card(cx, cy, 140, 160, Z + 8.6, art.tileGlass, 8);
    float(frame, bed, screen, glass.mesh);

    // The Siliqua mark, which arrives after the scene is built.
    const logo = new Image();
    const mark = decal(
      262,
      216,
      60,
      74,
      0,
      Z + 7,
      (c) => {
        if (logo.naturalWidth) c.drawImage(logo, 0, 0, 60, 74);
      },
      6,
    );
    logo.onload = () => {
      mark.draw(0);
      redraw();
    };
    logo.onerror = () =>
      console.error("portfolio scene: cannot load", logo.src);
    logo.src = "/siliqua-logo.png";
    float(mark.mesh);

    // Scrolling stripes under the tile.
    const stripes = decal(
      372,
      322.5,
      HATCH,
      9,
      0,
      Z + 0.4,
      (c) => {
        c.fillStyle = "#f1e3e8";
        c.fillRect(0, 0, HATCH, 9);
        c.strokeStyle = art.WINE;
        c.lineWidth = 3.6;
        // One stripe past both edges, so the pattern repeats without a seam.
        for (let x = -2 * STRIPE; x <= HATCH + STRIPE; x += STRIPE) {
          c.beginPath();
          c.moveTo(x, 11);
          c.lineTo(x + 11, -2);
          c.stroke();
        }
      },
      5,
    ).mesh;
    const hatch = (stripes.material as THREE.MeshBasicMaterial)
      .map as THREE.Texture;
    hatch.wrapS = T.RepeatWrapping;

    // One row of dots for each side.
    const [yes, no] = (["YES", "NO"] as const).map((side, row) => {
      const y = 336 + row * 9;
      card(346, y, 18, 8, Z + 0.4, (c) => {
        c.fillStyle = "#0d0f14";
        c.font = "700 5.6px ui-sans-serif,system-ui,sans-serif";
        c.textAlign = "right";
        c.textBaseline = "middle";
        c.fillText(side, 353, y);
      });
      return Array.from({ length: DOTS }, (_, i) =>
        disc(362 + i * 8.6, y, 3.1, Z, 3, grey),
      );
    });

    // Book button, name pill and the wedge under it.
    disc(337, 372, 11, Z, 3, pale);
    disc(337, 372, 8.5, Z + 3, 1, white);
    card(337, 372, 28, 28, Z + 4.3, art.bookRing, 10);
    card(
      440,
      380,
      190,
      80,
      Z + 0.25,
      (c) =>
        shadow(c, [rounded(art.PILL, 5)], {
          x: 4,
          y: 9,
          blur: 7,
          alpha: 0.45,
          scale: 3,
        }),
      3,
    );
    const pill = slab(rounded(art.PILL, 5), Z + 3, 8, wine);
    const name = card(440, 370, 156, 36, Z + 13, art.pillFace, 8);
    float(pill, name.mesh);
    slab(art.WEDGE, Z, 4);
    for (const x of [414, 426]) disc(x, 394.5, 2, Z + 5.6, 1, white);

    // Right edge: a tab, a bar and three arrows that light in turn.
    pad(482, 248, 9, 20, 3, 0, 2, 4, dark);
    pad(486, 285, 5, 36, 2, 0, 2, 4, dark);
    const arrows = [0, 1, 2].map((i) => {
      const x = 478 + i * 10;
      return slab(
        [
          [x, 311],
          [x + 8, 317],
          [x, 323],
        ],
        2,
        3,
        dark,
        0.4,
      );
    });

    // Five small blocks under the black panel.
    const blocks = [0, 1, 2, 3, 4].map((i) =>
      pad(422 + i * 8, 473, 5, 6, 1, 0, 0, 3, dark),
    );

    // Indicator lights.
    const blinkers = (
      [
        [100, 175],
        [452, 262],
        [240, 292],
        [458, 396],
        [384, 457],
      ] as const
    ).map(([x, y]) => disc(x, y, 2.4, Z, 2, burgundy));

    // Signals running along the frame.
    const spark = new T.CylinderGeometry(2.4, 2.4, 1.5, 20).rotateX(
      Math.PI / 2,
    );
    const pulses = art.CIRCUITS.map(
      (circuit): Pulse => ({
        mesh: put(new T.Mesh(spark, burgundy), 0, 0, -0.5),
        at: route(circuit),
      }),
    );

    kit.release();

    return {
      world,
      floating,
      liquid,
      needle,
      slots,
      bead,
      hatch,
      yes: yes ?? [],
      no: no ?? [],
      arrows,
      blocks,
      pulses,
      blinkers,
      colours: { yes: burgundy, no: black, idle: grey },
    };
  },
  frame(s, f) {
    // A still frame with both rows partly lit.
    const t = f.reduced ? 2.2 : f.time;
    const entered = f.reduced ? 1 : ease(Math.min(1, f.time / 1.5));

    if (s.liquid.uniforms.t) s.liquid.uniforms.t.value = t;
    s.needle.rotation.z = -t * 0.8;
    s.slots.forEach((slot, i) => {
      slot.rotation.z = (i ? -t : t) * 0.6;
    });
    s.bead.position.x = 299 - Math.cos(t * 1.1) * 33;
    s.hatch.offset.x = -((t * 6) / HATCH) % 1;

    // The two sides share a fixed number of lit dots, so one grows as the other shrinks.
    const share = 3 + Math.round((Math.sin(t * 0.7) + 1) * 2.5);
    for (const [row, lit, colour] of [
      [s.yes, share, s.colours.yes],
      [s.no, 11 - share, s.colours.no],
    ] as const)
      row.forEach((dot, i) => {
        dot.material = i < lit ? colour : s.colours.idle;
      });
    s.arrows.forEach((arrow, i) => {
      arrow.visible = Math.floor(t * 3) % 4 >= i;
    });
    s.blocks.forEach((block, i) => {
      block.visible = Math.floor(t * 5) % 7 !== i;
    });
    for (const [i, { mesh, at }] of s.pulses.entries()) {
      const [x, y] = at(t * 50 + i * 90);
      mesh.position.x = x;
      mesh.position.y = -y;
    }
    s.blinkers.forEach((light, i) => {
      light.visible = Math.sin(t * (1.5 + i * 0.35) + i * 2) > -0.4;
    });

    sway(s.world, s.floating, t, entered, f.pointer);
  },
};
