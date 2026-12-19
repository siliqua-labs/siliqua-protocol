import { ThreeScene } from "../../components/three/ThreeScene";
import type { Weighing } from "../../components/three/weighScene";
import styles from "./page.module.css";

// The reading is written out under the scene, so it does not depend on seeing the picture.
export function Scale({ weighing }: { weighing: Weighing | null }) {
  const percent = (weighing?.vsGriBps ?? 0) / 100;
  const summary = weighing
    ? `${weighing.label}: paid ${weighing.paid} USDG an hour against GRI ${weighing.gri}, ${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`
    : "No fill to weigh yet";
  return (
    <figure className={styles.scale}>
      <ThreeScene
        kind="weigh"
        weighing={weighing}
        label={summary}
        className={styles.stage}
        fallback={<p>The 3D balance needs WebGL.</p>}
      />
      <figcaption>{summary}</figcaption>
    </figure>
  );
}
