"use client";

import Link from "next/link";
import { useState } from "react";
import { formatUnits } from "viem";
import { ThreeScene } from "../../components/three/ThreeScene";
import type { Weighing } from "../../components/three/weighScene";
import ui from "../../components/ui.module.css";
import styles from "./page.module.css";

const GPUS = [
  ["h100", "H100"],
  ["h200", "H200"],
  ["b200", "B200"],
  ["b300", "B300"],
  ["a100", "A100"],
  ["4090", "RTX 4090"],
] as const;

type Quote = {
  gri: { microUsd: string; status: string };
  offers: { vendor: string; microUsdPerHour: string; ratioBps: string }[];
  error?: string;
};

const usd = (micro: string) => Number(formatUnits(BigInt(micro), 6)).toFixed(3);

// The public quote needs no sign-in and buys nothing.
async function cheapestOffer(gpu: string, name: string): Promise<Weighing> {
  const response = await fetch(
    `/carat-api/quotes?gpu=${gpu}&hours=1&ceiling=1.5`,
  );
  const quote = (await response.json()) as Quote;
  if (!response.ok)
    throw new Error(quote.error ?? `quote failed (${response.status})`);
  const [best] = [...quote.offers].sort((a, b) =>
    Number(BigInt(a.microUsdPerHour) - BigInt(b.microUsdPerHour)),
  );
  if (!best) throw new Error(`No vendor offers ${name} right now`);
  const stale = quote.gri.status === "LIVE" ? "" : " (GRI is not live)";
  return {
    label: `Offer now, ${name} on ${best.vendor}${stale}`,
    side: "offer",
    paid: usd(best.microUsdPerHour),
    gri: usd(quote.gri.microUsd),
    vsGriBps: Number(best.ratioBps) - 10_000,
  };
}

// The reading is written out under the scene, so it does not depend on seeing the picture.
export function Scale({ fill }: { fill: Weighing | null }) {
  const [weighing, setWeighing] = useState(fill);
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function weigh(gpu: string, name: string) {
    setAsked(gpu);
    setBusy(true);
    setProblem("");
    try {
      setWeighing(await cheapestOffer(gpu, name));
    } catch (error) {
      console.warn(`exagium: no quote for ${gpu}`, error);
      setProblem(error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  }

  const percent = (weighing?.vsGriBps ?? 0) / 100;
  const summary = weighing
    ? `${weighing.label}: ${weighing.side === "offer" ? "asks" : "paid"} ${weighing.paid} USDG an hour against GRI ${weighing.gri}, ${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`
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
      <figcaption aria-live="polite">
        {busy ? "Asking the vendors…" : problem || summary}
      </figcaption>
      <fieldset className={styles.weigh}>
        <legend className="label">Weigh an offer now</legend>
        {GPUS.map(([gpu, name]) => (
          <button
            key={gpu}
            type="button"
            className={`${ui.btn} ${ui.small}`}
            aria-pressed={asked === gpu}
            disabled={busy}
            onClick={() => weigh(gpu, name)}
          >
            {name}
          </button>
        ))}
      </fieldset>
      <p className={styles.weighNote}>
        Looking buys nothing. <Link href="/carat">Rent on Carat</Link>
      </p>
    </figure>
  );
}
