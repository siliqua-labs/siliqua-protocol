"use client";

import { useState } from "react";
import ui from "./ui.module.css";

const ICONS = {
  idle: "M9 9h11v11H9z M5 15H4V4h11v1",
  copied: "M5 12l5 5 9-10",
  failed: "M6 6l12 12 M18 6L6 18",
};
const SPOKEN = { idle: "", copied: "Copied", failed: "Copy failed" };

export function CopyButton({
  text,
  iconClassName,
  label,
}: {
  text: string;
  // Set both for a round icon button instead of the text one.
  iconClassName?: string;
  label?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      className={iconClassName ?? `${ui.btn} ${ui.small}`}
      aria-label={label && (SPOKEN[state] || label)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("copied");
        } catch (err) {
          console.error("clipboard write failed", err);
          setState("failed");
        }
      }}
    >
      {iconClassName ? (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d={ICONS[state]} />
        </svg>
      ) : state === "copied" ? (
        "Copied"
      ) : state === "failed" ? (
        "Copy failed. Select the text."
      ) : (
        "Copy"
      )}
    </button>
  );
}
