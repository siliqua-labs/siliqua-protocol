"use client";

import { type ReactNode, useRef } from "react";
import styles from "./ScrollReveal.module.css";
import { usePlayOnView } from "./usePlayOnView";

// Brings in each descendant marked `data-block data-reveal` as it scrolls into view. The value
// of `data-reveal` picks the direction ("left", "right", "zoom"; empty rises), and `--i`
// staggers siblings. Without JavaScript or with reduced motion everything is simply visible.
export function ScrollReveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // A low share, so tall blocks do not leave their space empty.
  usePlayOnView(ref, 0.15);

  return (
    <div ref={ref} className={styles.stage}>
      <div className={styles.progress} aria-hidden="true" />
      {children}
    </div>
  );
}
