// Shared kit of the layered panel scenes. Everything is placed in the pixels of a square
// layout: x right, y down, z toward the viewer.
import type * as THREE from "three";
import type { Three, Track } from "./mount";
import { canvas2d, colorTexture, linear } from "./scenes";

export type Point = [number, number];
export type Ink = CanvasRenderingContext2D;
export type Decal = { mesh: THREE.Mesh; draw: (value: number) => void };

export const INK = "#0d0f14";
export const FONT = "ui-sans-serif,system-ui,sans-serif";
const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
// Scene units per layout pixel.
const PIXEL = 1 / 55;

export const circle = (c: Ink, x: number, y: number, r: number) => {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
};
export const path = (c: Ink, points: Point[], close = false) => {
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  if (close) c.closePath();
};
export const segment = (
  c: Ink,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) =>
  path(c, [
    [ax, ay],
    [bx, by],
  ]);
export const stroke = (
  c: Ink,
  colour: string,
  width: number,
  alpha = 1,
  dash: number[] = [],
) => {
  c.globalAlpha = alpha;
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.setLineDash(dash);
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha = 1;
};
export const dot = (
  c: Ink,
  x: number,
  y: number,
  r: number,
  colour: string,
) => {
  circle(c, x, y, r);
  c.fillStyle = colour;
  c.fill();
};
export const triangle = (
  c: Ink,
  a: Point,
  b: Point,
  d: Point,
  colour = "#fff",
) => {
  path(c, [a, b, d], true);
  c.fillStyle = colour;
  c.fill();
};
export function text(
  c: Ink,
  value: string,
  x: number,
  y: number,
  size: number,
  {
    colour = "#fff",
    weight = 500,
    align = "left" as CanvasTextAlign,
    spacing = 0,
    alpha = 1,
  } = {},
) {
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = colour;
  c.font = `${weight} ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.letterSpacing = `${spacing}px`;
  c.fillText(value, x, y);
  c.restore();
}

// Soft shadow of some shapes. They are drawn off the canvas so only the blur lands on it,
// because canvas filters are not available in every browser.
export function shadow(
  c: Ink,
  shapes: Point[][],
  { x = 3, y = 6, blur = 9, alpha = 0.2, scale = 1.5 },
) {
  c.save();
  c.shadowColor = `rgba(20,24,34,${alpha})`;
  c.shadowBlur = blur * scale;
  c.shadowOffsetX = (2000 + x) * scale;
  c.shadowOffsetY = y * scale;
  c.fillStyle = "#000";
  c.translate(-2000, 0);
  for (const shape of shapes) {
    path(c, shape, true);
    c.fill();
  }
  c.restore();
}

export const round = (x: number, y: number, r: number) =>
  Array.from(
    { length: 48 },
    (_, i): Point => [
      x + Math.cos((i / 48) * TAU) * r,
      y + Math.sin((i / 48) * TAU) * r,
    ],
  );

// Rounds every corner of a polygon.
export const rounded = (points: Point[], radius: number) =>
  points.flatMap(([x, y], i) => {
    const [ax, ay] = points[(i + points.length - 1) % points.length] ?? [x, y];
    const [bx, by] = points[(i + 1) % points.length] ?? [x, y];
    const into = Math.hypot(ax - x, ay - y);
    const out = Math.hypot(bx - x, by - y);
    const u = Math.min(radius, into * 0.45) / into;
    const v = Math.min(radius, out * 0.45) / out;
    const s = [x + (ax - x) * u, y + (ay - y) * u] as const;
    const e = [x + (bx - x) * v, y + (by - y) * v] as const;
    return Array.from({ length: 7 }, (_, k): Point => {
      const q = k / 6;
      const w = 1 - q;
      return [
        w * w * s[0] + 2 * w * q * x + q * q * e[0],
        w * w * s[1] + 2 * w * q * y + q * q * e[1],
      ];
    });
  });

// The point `distance` along a route, starting over at its end.
export function route(points: Point[]) {
  let length = 0;
  let previous: Point | undefined;
  const stops = points.map(([x, y]) => {
    if (previous) length += Math.hypot(x - previous[0], y - previous[1]);
    previous = [x, y];
    return { x, y, at: length };
  });
  return (distance: number): Point => {
    const along = distance % length;
    const next = Math.max(
      1,
      stops.findIndex((stop) => stop.at >= along),
    );
    const a = stops[next - 1];
    const b = stops[next];
    if (!a || !b) return [0, 0];
    const share = (along - a.at) / (b.at - a.at);
    return [a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share];
  };
}

const VERTEX = `varying vec2 vU;
void main() {
  vU = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
// Slow marbled liquid in black, burgundy and rose.
const FRAGMENT = `varying vec2 vU; uniform float t; uniform float s;
void main() {
  vec2 q = (vU + .5) * 2.3 + s;
  float time = t * .12;
  for (int i = 0; i < 4; i++) {
    q += vec2(sin(q.y * 1.7 + time + float(i) * 1.3),
              cos(q.x * 1.5 - time * 1.1 + float(i) * 2.1)) * .55;
  }
  float f = .5 + .5 * sin(q.x * 1.9 + q.y * 1.3);
  float b = .5 + .5 * sin(f * 9. + q.x * 1.2 - q.y * .8);
  vec3 c = mix(vec3(.03, .0, .015), vec3(.34, .03, .13), smoothstep(.15, .75, f));
  c = mix(c, vec3(.82, .1, .3), smoothstep(.55, .9, b) * smoothstep(.3, .8, f));
  c = mix(c, vec3(1., .66, .76), pow(smoothstep(.93, 1., b), 2.) * .8);
  gl_FragColor = vec4(c, 1.);
}`;

type Layout = {
  // Side of the square layout the sheets cover, and the pixel at the centre of the scene.
  size: number;
  centre: Point;
  // How much taller than wide a pixel of height is, so the stack reads.
  depth: number;
};

// Sets up the lights and the board of a panel scene and returns the builders that fill it.
export function panel(
  T: Three,
  scene: THREE.Scene,
  track: Track,
  key: THREE.DirectionalLight,
  { size, centre, depth }: Layout,
) {
  const world = new T.Group();
  world.rotation.order = "YXZ";
  scene.add(world, new T.AmbientLight(0xffffff, 0.55));
  // Shadows here are painted, so the lights only shade. They ride on the panel.
  key.intensity = 1.35;
  key.position.set(-3.5, 4.5, 13);
  const fill = new T.DirectionalLight(0xffffff, 0.22);
  fill.position.set(6, -3, 8);
  world.add(key, key.target, fill);

  const board = new T.Group();
  board.scale.set(PIXEL, PIXEL, PIXEL * depth);
  board.position.set(-centre[0] * PIXEL, centre[1] * PIXEL, 0);
  world.add(board);

  const matte = (colour: number, roughness = 0.45) =>
    new T.MeshStandardMaterial({
      color: linear(T, colour),
      roughness,
      metalness: 0,
    });
  // Lambert has no highlight, so deep colours stay deep under the lights.
  const lambert = (colour: number) =>
    new T.MeshLambertMaterial({ color: linear(T, colour) });
  const black = lambert(0x0b0c10);
  const blackSide = lambert(0x2a2d36);
  const white = matte(0xfbfbfc, 0.4);
  const pale = matte(0xeceef1, 0.4);
  const grey = matte(0xc9ccd2, 0.5);
  const burgundy = matte(0xa3193f, 0.35);
  const edgeLine = new T.LineBasicMaterial({
    color: linear(T, 0x9ea3ab),
    transparent: true,
    opacity: 0.45,
  });
  const dark: THREE.Material[] = [black, blackSide];
  const light: THREE.Material[] = [white, grey];

  const put = <M extends THREE.Object3D>(
    object: M,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = board,
  ) => {
    object.position.set(x, -y, z);
    parent.add(object);
    return object;
  };
  const solid = (
    shape: THREE.Shape,
    height: number,
    bevel: number,
    material: THREE.Material[],
  ) =>
    new T.Mesh(
      new T.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 2,
        curveSegments: 20,
      }),
      material,
    );
  // A solid with corners at layout points, standing on `z`.
  const slab = (
    points: Point[],
    z: number,
    height: number,
    material = dark,
    bevel = 0.8,
  ) => {
    const mesh = solid(
      new T.Shape(points.map(([x, y]) => new T.Vector2(x, -y))),
      height,
      bevel,
      material,
    );
    mesh.position.z = z + bevel;
    board.add(mesh);
    return mesh;
  };
  const roundRect = (w: number, h: number, r: number) => {
    const s = new T.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
  // Traces the sharp edges of a solid, so white on white stays legible.
  const outlined = <M extends THREE.Mesh>(mesh: M) => {
    mesh.add(
      new T.LineSegments(new T.EdgesGeometry(mesh.geometry, 35), edgeLine),
    );
    return mesh;
  };
  // A rounded rectangle centred on a layout point, turned clockwise by `turn` degrees.
  const pad = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    turn: number,
    z: number,
    height: number,
    material = light,
  ) => {
    const mesh = outlined(solid(roundRect(w, h, r), height, 0.6, material));
    put(mesh, x, y, z + 0.6);
    mesh.rotation.z = -turn * DEGREE;
    return mesh;
  };
  const disc = (
    x: number,
    y: number,
    radius: number,
    z: number,
    height: number,
    material: THREE.Material,
    parent: THREE.Object3D = board,
  ) =>
    put(
      new T.Mesh(
        new T.CylinderGeometry(radius, radius, height, 48).rotateX(Math.PI / 2),
        material,
      ),
      x,
      y,
      z + height / 2,
      parent,
    );
  // A drawing on a flat card. `paint` works in layout pixels from the card's top left.
  const decal = (
    x: number,
    y: number,
    w: number,
    h: number,
    turn: number,
    z: number,
    paint: (c: Ink, value: number) => void,
    sharpness = 8,
    value = 0,
    redrawn = false,
  ): Decal => {
    const [canvas, c] = canvas2d(
      Math.ceil(w * sharpness),
      Math.ceil(h * sharpness),
    );
    const map = colorTexture(T, track, canvas);
    if (redrawn) {
      // Mipmaps would be rebuilt on every redraw.
      map.generateMipmaps = false;
      map.minFilter = T.LinearFilter;
    }
    const mesh = put(
      new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      ),
      x,
      y,
      z,
    );
    mesh.rotation.z = -turn * DEGREE;
    const draw = (next: number) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(sharpness, 0, 0, sharpness, 0, 0);
      c.save();
      paint(c, next);
      c.restore();
      map.needsUpdate = true;
    };
    draw(value);
    return { mesh, draw };
  };
  // A drawing that covers the whole layout, painted in layout pixels.
  const sheet = (z: number, paint: (c: Ink) => void, sharpness: number) =>
    decal(size / 2, size / 2, size, size, 0, z, paint, sharpness);

  // A moving liquid screen, and the glass sheen laid over it.
  const liquid = (seed: number) =>
    new T.ShaderMaterial({
      uniforms: { t: { value: 0 }, s: { value: seed } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
  const [gloss, g] = canvas2d(256);
  const sheen = g.createLinearGradient(0, 0, 256, 256);
  sheen.addColorStop(0, "rgba(255,255,255,.38)");
  sheen.addColorStop(0.42, "rgba(255,255,255,.05)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,.55)";
  g.lineWidth = 3;
  g.strokeRect(2, 2, 252, 252);
  const glass = new T.MeshBasicMaterial({
    map: colorTexture(T, track, gloss),
    transparent: true,
    depthWrite: false,
  });

  // Parts that drop into place on first view and then breathe.
  const floating: { part: THREE.Object3D; z: number; phase: number }[] = [];
  const float = (...parts: THREE.Object3D[]) => {
    const phase = floating.length;
    for (const part of parts)
      floating.push({ part, z: part.position.z, phase });
  };

  // Hands every geometry and material to the disposer. Call once the scene is built.
  const release = () =>
    scene.traverse((o) => {
      if (!(o instanceof T.Mesh || o instanceof T.LineSegments)) return;
      track(o.geometry);
      for (const material of [o.material].flat()) track(material);
    });

  return {
    world,
    board,
    materials: { black, white, pale, grey, burgundy, dark, light },
    matte,
    lambert,
    put,
    slab,
    roundRect,
    outlined,
    pad,
    disc,
    decal,
    sheet,
    liquid,
    glass,
    floating,
    float,
    release,
  };
}

export type Floating = ReturnType<typeof panel>["floating"];

// Moves the floating parts and turns the whole panel for one frame.
export function sway(
  world: THREE.Group,
  floating: Floating,
  t: number,
  entered: number,
  pointer: { x: number; y: number },
) {
  for (const { part, z, phase } of floating)
    part.position.z =
      z + Math.sin(t * 0.9 + phase) * 1.6 + (1 - entered) * (30 + phase * 8);
  world.scale.setScalar(0.9 + entered * 0.1);
  // The shared pointer spans half the range the references used.
  world.rotation.y = Math.sin(t * 0.22) * 0.12 + pointer.x * 0.64;
  world.rotation.x = -0.05 + Math.sin(t * 0.17) * 0.04 + pointer.y * 0.32;
}
