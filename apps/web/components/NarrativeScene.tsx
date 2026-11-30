import { type CSSProperties, useId } from "react";
import type { Narrative } from "../lib/api/types";
import styles from "./NarrativeScene.module.css";

// One small moving drawing per narrative. Decorative: nothing in them encodes data.

// `--d` delays the build of a part, `--l` its loop.
const timing = (delay: number, loop = 0) =>
  ({ "--d": `${delay}s`, "--l": `${loop}s` }) as CSSProperties;

// A power feed running into two server racks.
function PowerScene() {
  return (
    <>
      <path
        className={styles.wire}
        pathLength={1}
        d="M40 52H62M77 90v7h38v-7"
      />
      <path
        className={styles.flow}
        style={timing(0, 0)}
        pathLength={1}
        d="M40 52H62"
      />
      <path
        className={styles.flow}
        style={timing(0, 0.7)}
        pathLength={1}
        d="M77 90v7h38v-7"
      />
      <g className={styles.pop} style={timing(0.1)}>
        <circle
          className={styles.halo}
          style={timing(0)}
          cx="24"
          cy="52"
          r="16"
        />
        <circle className={styles.solid} cx="24" cy="52" r="16" />
        <path className={styles.bolt} d="M27 41l-11 14h8l-3 10 11-14h-8z" />
      </g>
      {[62, 100].map((x, rack) => (
        <g key={x} className={styles.pop} style={timing(0.25 + rack * 0.15)}>
          <rect
            className={styles.frame}
            x={x}
            y="14"
            width="30"
            height="76"
            rx="4"
          />
          {[0, 1, 2, 3].map((slot) => (
            <g key={slot}>
              <rect
                className={styles.slot}
                x={x + 4}
                y={20 + slot * 17}
                width="22"
                height="12"
                rx="2"
              />
              <path
                className={styles.thin}
                d={`M${x + 8} ${26 + slot * 17}h8`}
              />
              <circle
                className={styles.led}
                style={timing(0, (slot * 3 + rack * 5) * -0.23)}
                cx={x + 21}
                cy={26 + slot * 17}
                r="2"
              />
            </g>
          ))}
        </g>
      ))}
    </>
  );
}

const TASKS = [
  [70, 8, "M66 8l3 3 5-6"],
  [108, 74, "M104 71h8M104 75h8M104 79h5"],
  [32, 74, "M32 70v8M28 74h8"],
] as const;

// A robot with its tasks circling it.
function AgentsScene() {
  return (
    <>
      <circle className={styles.orbit} cx="70" cy="52" r="44" />
      <g className={styles.spin}>
        {TASKS.map(([x, y, glyph], i) => (
          // The counter turn keeps each task upright while it travels.
          <g key={glyph} className={styles.upright}>
            <g className={styles.pop} style={timing(0.5 + i * 0.15)}>
              <circle className={styles.solid} cx={x} cy={y} r="9" />
              <path className={styles.mark} d={glyph} />
            </g>
          </g>
        ))}
      </g>
      <g className={styles.bob}>
        <g className={styles.pop} style={timing(0.15)}>
          <path className={styles.line} d="M70 36V28" />
          <circle
            className={styles.halo}
            style={timing(0)}
            cx="70"
            cy="26"
            r="4"
          />
          <circle className={styles.accent} cx="70" cy="26" r="3.5" />
          <path className={styles.line} d="M47 48v10M93 48v10" />
          <rect
            className={styles.solid}
            x="51"
            y="36"
            width="38"
            height="32"
            rx="9"
          />
          <rect
            className={styles.screen}
            x="56"
            y="42"
            width="28"
            height="14"
            rx="7"
          />
          <circle className={styles.eye} cx="64" cy="49" r="3" />
          <circle className={styles.eye} cx="76" cy="49" r="3" />
          <path className={styles.line} d="M63 62h14" />
        </g>
      </g>
    </>
  );
}

const LAYERS = [
  [14, [24, 52, 80]],
  [58, [16, 40, 64, 88]],
  [100, [34, 70]],
] as const;
// Three routes through the layers, taken one after another.
const ROUTES = [
  "M14 24L58 40L100 34L126 52",
  "M14 52L58 16L100 70L126 52",
  "M14 80L58 64L100 34L126 52",
];

// A small network turning inputs into one answer.
function InferenceScene() {
  const edges = LAYERS.slice(1).flatMap(([x, ys], layer) => {
    const [fromX, fromYs] = LAYERS[layer] as (typeof LAYERS)[number];
    return fromYs.flatMap((a) => ys.map((b) => `M${fromX} ${a}L${x} ${b}`));
  });
  return (
    <>
      <path
        className={styles.mesh}
        d={`${edges.join("")}M100 34L126 52L100 70`}
      />
      {ROUTES.map((route, i) => (
        <path
          key={route}
          className={styles.signal}
          style={timing(0, 0.8 + i * 0.9)}
          pathLength={1}
          d={route}
        />
      ))}
      {LAYERS.map(([x, ys], layer) =>
        ys.map((y, i) => (
          <g
            key={`${x}-${y}`}
            className={styles.pop}
            style={timing(layer * 0.2 + i * 0.05)}
          >
            <circle className={styles.solid} cx={x} cy={y} r="5.5" />
            <circle
              className={styles.fire}
              style={timing(0, layer * 0.35 + i * 0.5)}
              cx={x}
              cy={y}
              r="3"
            />
          </g>
        )),
      )}
      <g className={styles.pop} style={timing(0.7)}>
        <circle
          className={styles.halo}
          style={timing(0)}
          cx="126"
          cy="52"
          r="9"
        />
        <circle className={styles.accent} cx="126" cy="52" r="8" />
        <path className={styles.onAccent} d="M122 52l3 3 5-6" />
      </g>
    </>
  );
}

// An isometric block of half-width `s` centred on (x, y).
function Block({ x, y, s }: { x: number; y: number; s: number }) {
  const h = s / 2;
  return (
    <>
      <path
        className={styles.solid}
        d={`M${x} ${y - s}l${s} ${h}v${s}l${-s} ${h}l${-s} ${-h}v${-s}z`}
      />
      <path
        className={styles.lid}
        d={`M${x} ${y - s}l${s} ${h}l${-s} ${h}l${-s} ${-h}z`}
      />
      <path className={styles.line} d={`M${x} ${y}v${s}`} />
    </>
  );
}

const PEERS = [
  [20, 24],
  [118, 20],
  [22, 82],
  [120, 80],
] as const;

// Machines in different places working as one network.
function DepinScene() {
  return (
    <>
      <path
        className={styles.mesh}
        d="M20 24L118 20L120 80L22 82Z"
        strokeDasharray="2 4"
      />
      {PEERS.map(([x, y], i) => (
        <g key={`${x}-${y}`}>
          <path className={styles.wire} pathLength={1} d={`M${x} ${y}L70 52`} />
          <path
            className={styles.flow}
            style={timing(0, i * 0.45)}
            pathLength={1}
            d={`M${x} ${y}L70 52`}
          />
          <g className={styles.bob} style={timing(0, i * -0.9)}>
            <g className={styles.pop} style={timing(0.3 + i * 0.12)}>
              <Block x={x} y={y} s={10} />
            </g>
          </g>
        </g>
      ))}
      <g className={styles.bob} style={timing(0, -2)}>
        <g className={styles.pop} style={timing(0.1)}>
          <Block x={70} y={52} s={19} />
        </g>
      </g>
    </>
  );
}

// Chips riding a belt. One more chip than fits, so the loop has no gap.
function SupplyScene() {
  const id = useId();
  return (
    <>
      {/* Chips fade in and out at the ends of the belt instead of being cut. */}
      <linearGradient id={`${id}fade`}>
        <stop offset="0" stopColor="#000" />
        <stop offset="0.14" stopColor="#fff" />
        <stop offset="0.86" stopColor="#fff" />
        <stop offset="1" stopColor="#000" />
      </linearGradient>
      <mask id={`${id}mask`} maskUnits="userSpaceOnUse">
        <rect x="4" y="0" width="132" height="80" fill={`url(#${id}fade)`} />
      </mask>
      <g className={styles.pop} style={timing(0.1)}>
        <rect
          className={styles.frame}
          x="4"
          y="70"
          width="132"
          height="20"
          rx="10"
        />
        {[16, 43, 70, 97, 124].map((x) => (
          <g key={x} className={styles.roll}>
            <circle className={styles.slot} cx={x} cy="80" r="6" />
            <path className={styles.thin} d={`M${x - 5} 80h10M${x} 75v10`} />
          </g>
        ))}
      </g>
      <g mask={`url(#${id}mask)`}>
        <g className={styles.belt}>
          {[-38, 8, 54, 100].map((x, i) => (
            <g key={x} className={styles.pop} style={timing(0.2 + i * 0.12)}>
              <path
                className={styles.line}
                d={`M${x + 9} 40v-6M${x + 18} 40v-6M${x + 27} 40v-6M${x + 9} 64v6M${x + 18} 64v6M${x + 27} 64v6`}
              />
              <rect
                className={styles.solid}
                x={x + 3}
                y="40"
                width="30"
                height="24"
                rx="4"
              />
              <rect
                className={styles.lid}
                x={x + 11}
                y="46"
                width="14"
                height="12"
                rx="2"
              />
            </g>
          ))}
        </g>
      </g>
      {/* A gripper placing the next chip. */}
      <path className={styles.line} d="M48 4h44" />
      <g className={styles.reach}>
        <path className={styles.line} d="M70 4v10" />
        <path className={styles.mark} d="M60 24v-6q0-4 4-4h12q4 0 4 4v6" />
        <rect
          className={styles.lid}
          x="64"
          y="19"
          width="12"
          height="9"
          rx="2"
        />
      </g>
    </>
  );
}

// Loose shapes with no single theme.
function OtherScene() {
  return (
    <>
      <path
        className={styles.mesh}
        d="M24 28L70 52L112 22M70 52L30 80M70 52L108 78"
        strokeDasharray="2 4"
      />
      {[
        <circle key="ring" className={styles.solid} cx="24" cy="28" r="10" />,
        <rect
          key="square"
          className={styles.solid}
          x="102"
          y="12"
          width="20"
          height="20"
          rx="4"
        />,
        <path key="triangle" className={styles.solid} d="M30 68l12 21H18z" />,
        <path
          key="diamond"
          className={styles.lid}
          d="M108 66l12 12-12 12-12-12z"
        />,
        <path key="plus" className={styles.mark} d="M62 12v14M55 19h14" />,
      ].map((shape, i) => (
        <g key={shape.key} className={styles.bob} style={timing(0, i * -0.8)}>
          <g className={styles.pop} style={timing(0.15 + i * 0.12)}>
            {shape}
          </g>
        </g>
      ))}
      <g className={styles.pop} style={timing(0.1)}>
        <circle className={styles.solid} cx="70" cy="52" r="17" />
        {[62, 70, 78].map((x, i) => (
          <circle
            key={x}
            className={styles.dots}
            style={timing(0, i * 0.2)}
            cx={x}
            cy="52"
            r="2.6"
          />
        ))}
      </g>
    </>
  );
}

const SCENES: Record<string, () => React.JSX.Element> = {
  AI_AGENTS: AgentsScene,
  AI_INFERENCE: InferenceScene,
  DATACENTER_POWER: PowerScene,
  DEPIN_COMPUTE: DepinScene,
  GPU_SUPPLY: SupplyScene,
};

/** A narrative the api adds later gets the loose shapes. */
export function NarrativeScene({ name }: { name: Narrative }) {
  const Drawing = SCENES[name] ?? OtherScene;
  return (
    <svg className={styles.scene} viewBox="0 0 140 104" aria-hidden="true">
      <Drawing />
    </svg>
  );
}
