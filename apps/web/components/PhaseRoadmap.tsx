"use client";

import { type CSSProperties, useRef } from "react";
import { type Phase, PhaseArt } from "./PhaseArt";
import styles from "./PhaseRoadmap.module.css";
import { StatusChip } from "./StatusChip";
import { usePlayOnView } from "./usePlayOnView";

export type RoadmapPhase = {
  phase: Phase;
  title: string;
  gate: string;
  running: boolean;
};

export function PhaseRoadmap({ phases }: { phases: RoadmapPhase[] }) {
  const ref = useRef<HTMLOListElement>(null);
  usePlayOnView(ref);

  return (
    <ol ref={ref} className={styles.roadmap}>
      {phases.map(({ phase, title, gate, running }, i) => (
        <li
          key={phase}
          className={styles.item}
          data-block
          data-running={running}
          style={{ "--i": i } as CSSProperties}
        >
          {/* The item keeps still under the pointer; only the card inside it lifts. */}
          <div className={styles.card}>
            <div className={styles.stage}>
              <PhaseArt phase={phase} />
              <span className={styles.number} aria-hidden="true">
                0{i + 1}
              </span>
            </div>
            <div className={styles.body}>
              <span className="label">Phase {i + 1}</span>
              <h3>{title}</h3>
              <StatusChip status={running ? "RUNNING" : "NOT_LIVE"} />
              <p>{gate}</p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
