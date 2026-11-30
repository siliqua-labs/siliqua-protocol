import { type RefObject, useEffect } from "react";

/**
 * Marks each `[data-block]` under `ref` as waiting, then as running once it scrolls into view.
 * `data-visible` follows the viewport so that looping animations can pause off screen. Without
 * JavaScript or with reduced motion nothing is marked, so blocks render complete. Blocks are
 * observed one by one, so stacked blocks on a phone do not finish before they are seen. `playAt`
 * is the visible share of a block that starts it; a tall block near the fold needs a low one, or
 * its space stays empty on first view.
 */
export function usePlayOnView(
  ref: RefObject<HTMLElement | null>,
  playAt = 0.4,
) {
  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const blocks = root.querySelectorAll<HTMLElement>("[data-block]");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const block = entry.target as HTMLElement;
          block.dataset.visible = String(entry.isIntersecting);
          // The ratio at a threshold crossing can land a hair under the threshold.
          if (entry.intersectionRatio > playAt - 0.01)
            block.dataset.play = "run";
        }
      },
      { threshold: [0, playAt] },
    );
    for (const block of blocks) {
      block.dataset.play = "wait";
      io.observe(block);
    }
    return () => {
      io.disconnect();
      for (const block of blocks) {
        delete block.dataset.play;
        delete block.dataset.visible;
      }
    };
  }, [ref, playAt]);
}
