import type { Metadata } from "next";
import board from "../../components/NarrativeBoard.module.css";
import { NarrativeExplorer } from "../../components/NarrativeExplorer";
import { NarrativeTrend } from "../../components/NarrativeTrend";
import { PlatformSummary } from "../../components/PlatformSummary";
import { PostWeighingArt } from "../../components/PostWeighingArt";
import { DataTable, Notice, SampleTag } from "../../components/primitives";
import { SceneFigure } from "../../components/SceneFigure";
import hero from "../../components/SceneHero.module.css";
import ui from "../../components/ui.module.css";
import { getNarratives } from "../../lib/api/client";
import { formatBpsPercent } from "../../lib/format";
import { narrativeNames } from "../../lib/narrativeNames";
import { latestReadout } from "../../lib/narrativeReadout";

export const metadata: Metadata = { title: "Narratives" };

export default async function NarrativesPage() {
  const { days, posts, postCounts, isSample } = await getNarratives();
  const sample = isSample ? <SampleTag /> : null;
  const recent = days.slice(-7).reverse();
  const names = narrativeNames(days.find((d) => d.bps)?.bps ?? {});
  const readout = latestReadout(days);
  return (
    <div className={`${ui.page} ${hero.top}`}>
      <div className={`label ${ui.sectionHead}`}>
        <b style={{ color: "var(--em)" }}>CMI</b> / COMPUTE MINDSHARE INDEX
      </div>
      <div className={board.hero}>
        <div>
          <h1>
            Where attention goes<span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p style={{ marginTop: 20 }}>
            Daily shares of compute narratives. Always 10,000 bps in total.{" "}
            {sample} There is no CMI market in v1.
          </p>
        </div>
        {readout && (
          <SceneFigure
            kind="narrative"
            readout={readout}
            label={`Narrative index instrument. Shares on ${readout.date}: ${readout.shares
              .map((s) => `${s.name} ${formatBpsPercent(s.bps)}`)
              .join(", ")}`}
            legend={[
              ["main", `Ring and readout: ${readout.date}`],
              ["muted", "Terrain: decorative"],
            ]}
          >
            {sample}
          </SceneFigure>
        )}
      </div>
      {days.length === 0 ? (
        <Notice>No CMI day has been computed yet.</Notice>
      ) : (
        <NarrativeExplorer days={days} />
      )}

      <h3 className={ui.h3} style={{ marginTop: 48 }}>
        {days.length > 1 ? `Last ${days.length} days` : "Trend"}
      </h3>
      {days.length > 0 && <NarrativeTrend days={days} />}
      <details style={{ marginTop: 10 }}>
        <summary className={`${ui.btn} ${ui.small}`}>View as table</summary>
        <div style={{ marginTop: 10 }}>
          <DataTable caption={<>CMI by day, bps {sample}</>}>
            <thead>
              <tr>
                <th scope="col">Date (UTC)</th>
                {names.map((n) => (
                  <th key={n} scope="col">
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recent.map((d) => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  {d.bps ? (
                    names.map((n) => <td key={n}>{d.bps?.[n]}</td>)
                  ) : (
                    <td colSpan={names.length}>▲ stale, not published</td>
                  )}
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      </details>

      <div className={board.posts}>
        <div>
          <h3 className={ui.h3} style={{ marginTop: 0 }}>
            Highest-weighted posts
          </h3>
          <p style={{ fontSize: 13 }}>
            Post text is not shown. Only post IDs, labels, bot scores and the
            labelling model hash are listed. Labelling is not third-party
            reproducible.
          </p>
          <p style={{ fontSize: 13 }}>
            Posts are ranked per platform. Bluesky has no account score, so
            every Bluesky post gets a neutral bot score of 0.50. Weight share is
            a post&apos;s part of its narrative&apos;s credibility, before time
            decay.
          </p>
        </div>
        <PostWeighingArt />
      </div>
      {postCounts && <PlatformSummary counts={postCounts} />}
      {posts.map((g) => (
        <div key={g.narrative} style={{ marginTop: 16 }}>
          <DataTable
            caption={
              <>
                {g.narrative} · highest-weighted posts per platform {sample}
              </>
            }
          >
            <thead>
              <tr>
                <th scope="col">Platform</th>
                <th scope="col">Post ID</th>
                <th scope="col">Label</th>
                <th scope="col">Bot score</th>
                <th scope="col">Model hash</th>
                <th scope="col">Weight share</th>
              </tr>
            </thead>
            <tbody>
              {g.rows.map((r) => (
                <tr key={r.postId}>
                  <td>{r.platform}</td>
                  <td className={ui.identifier}>{r.postId}</td>
                  <td>{r.label}</td>
                  <td>{r.botScore}</td>
                  <td className={ui.identifier}>{r.modelHash}</td>
                  <td>{formatBpsPercent(r.weightShareBps)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      ))}

      <div className={ui.card} style={{ marginTop: 32 }}>
        <p className="label">Method</p>
        <ul className={ui.list}>
          <li>
            A post counts for more when its account is older and its bot score
            is lower.
          </li>
          <li>Time decay with a 48-hour half-life.</li>
          <li>
            Each post gets one label, the highest-scoring narrative. Posts below
            the entry threshold go to OTHER.
          </li>
          <li>Shares are rounded to sum to exactly 10,000 bps.</li>
          <li>
            A day with zero raw weight is not published and is marked STALE.
          </li>
        </ul>
      </div>
    </div>
  );
}
