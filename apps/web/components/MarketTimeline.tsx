"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { elapsedShare, timeLeft } from "../lib/timeline";
import styles from "./MarketTimeline.module.css";

export type TimelineStep = {
  what: string;
  date: string;
  time: string;
  // Null on a sample market, which has weekdays but no real schedule.
  at: string | null;
};

const MEANING: Record<string, string> = {
  Opens: "Betting on YES or NO begins.",
  Closes: "Betting stops, 24 hours before the measured window.",
  "TWAP starts": "Hourly prints start to count toward the average.",
  "TWAP ends": "The window is over. Late reports have 3 more hours.",
  "Settle callable": "Anyone can settle the market on chain.",
};

export function MarketTimeline({
  steps,
  ended,
}: {
  steps: TimelineStep[];
  // Settled or void: nothing is left to wait for.
  ended: boolean;
}) {
  // Read after mount: the server and the reader do not share a clock.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const times = steps.map((s) => (s.at === null ? null : Date.parse(s.at)));
  const next =
    now === null || ended
      ? -1
      : times.findIndex((at) => at !== null && at > now);

  return (
    <ol className={styles.track}>
      {steps.map((step, i) => {
        const at = times[i] ?? null;
        const after = times[i + 1] ?? null;
        const done = now !== null && at !== null && at <= now;
        const state = done ? "done" : i === next ? "next" : "later";
        return (
          <li
            key={step.what}
            data-state={state}
            data-block
            data-reveal
            style={{ "--i": i } as CSSProperties}
          >
            <div className={styles.rail} aria-hidden="true">
              <span>{i + 1}</span>
              {i < steps.length - 1 ? (
                <i>
                  <b
                    style={
                      {
                        "--fill":
                          now === null || at === null || after === null
                            ? 0
                            : elapsedShare(at, after, now),
                      } as CSSProperties
                    }
                  />
                </i>
              ) : null}
            </div>
            <div className={styles.card}>
              <p className={styles.date}>
                {step.date} <small>{step.time}</small>
              </p>
              <h4>{step.what}</h4>
              <p>{MEANING[step.what]}</p>
              {state === "done" ? (
                <em>Passed</em>
              ) : state === "next" && at !== null && now !== null ? (
                <em>Next, in {timeLeft(at - now)}</em>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
