"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { feeScene } from "./feeScene";
import { marketScene } from "./marketScene";
import { methodScene } from "./methodScene";
import { mountScene } from "./mount";
import { oracleScene } from "./oracleScene";
import { portfolioScene } from "./portfolioScene";
import { coinScene, poolsScene, stackScene } from "./scenes";

type Kind =
  | "coin"
  | "stack"
  | "pools"
  | "method"
  | "market"
  | "portfolio"
  | "oracle"
  | "fees";

type Props = {
  kind: Kind;
  // Share of the YES pool, 0 to 1. Only used by "pools".
  yesShare?: number;
  label: string;
  className?: string;
  // Shown only if the scene fails to start (for example no WebGL), never while loading.
  fallback?: ReactNode;
};

function mountKind(el: HTMLElement, kind: Kind, yesShare: number) {
  switch (kind) {
    case "coin":
      return mountScene(el, coinScene);
    case "stack":
      return mountScene(el, stackScene);
    case "pools":
      return mountScene(el, poolsScene(yesShare));
    case "method":
      return mountScene(el, methodScene);
    case "market":
      return mountScene(el, marketScene);
    case "portfolio":
      return mountScene(el, portfolioScene);
    case "oracle":
      return mountScene(el, oracleScene);
    case "fees":
      return mountScene(el, feeScene);
  }
}

// three.js is imported on first approach to the viewport, so pages that never
// scroll to a scene never download it.
export function ThreeScene({
  kind,
  yesShare = 0.5,
  label,
  className,
  fallback,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        io.disconnect();
        const mounted = mountKind(el, kind, yesShare);
        mounted.then(
          (cleanup) => {
            if (cancelled) return cleanup();
            stop = cleanup;
          },
          (err) => {
            console.error(`3D scene "${kind}" failed, showing fallback`, err);
            if (!cancelled) setFailed(true);
          },
        );
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      stop?.();
      setFailed(false);
    };
  }, [kind, yesShare]);

  return (
    <div ref={ref} className={className} role="img" aria-label={label}>
      {failed ? fallback : null}
    </div>
  );
}
