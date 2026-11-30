import type { ReactNode } from "react";
import styles from "./SceneHero.module.css";
import { ThreeScene } from "./three/ThreeScene";

// A 3D schematic beside a title, with its legend. The scenes draw generated values,
// so every one is labelled as a schematic.
export function SceneFigure({
  kind,
  label,
  legend,
  children,
}: {
  kind: "market" | "portfolio" | "oracle" | "fees";
  label: string;
  legend: [dot: "main" | "muted" | "ink" | "warn", text: string][];
  children?: ReactNode;
}) {
  return (
    <figure className={styles.figure} data-kind={kind}>
      <ThreeScene kind={kind} label={label} className={styles.scene} />
      <figcaption>
        {legend.map(([dot, text]) => (
          <span key={text} data-dot={dot}>
            {text}
          </span>
        ))}
        {children}
        <span className={styles.note}>Schematic</span>
      </figcaption>
    </figure>
  );
}
