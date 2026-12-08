"use client";

import { useRef, useState } from "react";
import type { NarrativeDay } from "../lib/api/types";
import { at } from "../lib/at";
import styles from "./NarrativeBoard.module.css";
import { NarrativeTreemap } from "./NarrativeTreemap";
import { Notice } from "./primitives";
import ui from "./ui.module.css";
import { usePlayOnView } from "./usePlayOnView";

export function NarrativeExplorer({ days }: { days: NarrativeDay[] }) {
  // Opens on the newest day. Stepping replaces the native date picker.
  const [index, setIndex] = useState(days.length - 1);
  const day = at(days, index);
  const ref = useRef<HTMLDivElement>(null);
  usePlayOnView(ref, 0.15);
  const step = (label: string, to: number) => (
    <button
      type="button"
      className={`${ui.btn} ${ui.small}`}
      disabled={to < 0 || to >= days.length}
      onClick={() => setIndex(to)}
    >
      {label}
    </button>
  );
  return (
    <div ref={ref}>
      <p className="label">Date (UTC)</p>
      <div className={ui.stepper}>
        {step("Previous", index - 1)}
        <output aria-live="polite">{day.date}</output>
        {step("Next", index + 1)}
      </div>
      <div className={styles.block} data-block aria-live="polite">
        {day.bps ? (
          <NarrativeTreemap bps={day.bps} />
        ) : (
          <Notice>
            ▲ STALE · Not enough data was collected for this day. No CMI is
            published for it.
          </Notice>
        )}
      </div>
    </div>
  );
}
