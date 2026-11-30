"use client";

import { type CSSProperties, useRef } from "react";
import { MethodArt, type MethodStep } from "./MethodArt";
import styles from "./MethodPipeline.module.css";
import { usePlayOnView } from "./usePlayOnView";

const STEPS: { step: MethodStep; title: string; text: string }[] = [
  {
    step: "collect",
    title: "Collect",
    text: "Provider listing prices, sampled every 10 minutes.",
  },
  {
    step: "filter",
    title: "Filter",
    text: "Drop outliers. Require 5 valid sources.",
  },
  {
    step: "sign",
    title: "Sign",
    text: "Each operator signs its own value. The contract keeps the median.",
  },
  { step: "settle", title: "Settle", text: "Markets read the 24-hour TWAP." },
];

// What v1 does not do comes first and is marked as such.
const LIMITS = [
  {
    tag: "Limit",
    icon: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 010 6.5M18 14.5c2.3.8 3.5 2.6 3.5 5.5",
    text: "Operated by the Siliqua team. Operators are not independent yet.",
  },
  {
    tag: "Limit",
    icon: "M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.8 12.8",
    text: "No stake or slashing in v1.",
  },
  {
    tag: "Commitment",
    icon: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
    text: "Methodology and source list are published.",
  },
  {
    tag: "Commitment",
    icon: "M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4",
    text: "Changes are announced 14 days before they take effect.",
  },
];

export function MethodPipeline({ version }: { version: string }) {
  const ref = useRef<HTMLDivElement>(null);
  usePlayOnView(ref);

  return (
    <div ref={ref}>
      <ol className={styles.pipeline}>
        {STEPS.map(({ step, title, text }, i) => (
          <li
            key={step}
            className={styles.item}
            data-block
            style={{ "--i": i } as CSSProperties}
          >
            {/* The item keeps still under the pointer; only the card inside it lifts. */}
            <div className={styles.card}>
              <div className={styles.stage}>
                <span className={styles.number} aria-hidden="true">
                  0{i + 1}
                </span>
                <MethodArt step={step} />
              </div>
              <div className={styles.body}>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className={styles.limits} data-block>
        <p className="label">v{version} DRAFT · WHAT V1 IS, AND IS NOT</p>
        <ul>
          {LIMITS.map(({ tag, icon, text }, i) => (
            <li key={text} style={{ "--i": i } as CSSProperties}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={icon} />
              </svg>
              <div>
                <span data-tag={tag}>{tag}</span>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
