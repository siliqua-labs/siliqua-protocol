import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ButtonLink, DataTable, Notice } from "../../components/primitives";
import ui from "../../components/ui.module.css";
import { formatInt, formatUtc } from "../../lib/format";
import {
  type FillRecord,
  getExecutedPrices,
  getFillRecords,
  getRouterTotals,
} from "../../lib/routerFeed";
import styles from "./page.module.css";
import { Scale } from "./Scale";

export const metadata: Metadata = {
  title: "Exagium",
  description:
    "A compute router that checks every GPU offer against GRI before your agent pays, and publishes what was paid.",
};

const SHOWN = 20;

const price = (micro: string) => (Number(micro) / 1e6).toFixed(3);
const percent = (bps: string) =>
  `${Number(bps) > 0 ? "+" : ""}${(Number(bps) / 100).toFixed(1)}%`;

// The distance from GRI as a bar; 50% away or more fills its side.
const Meter = ({ bps }: { bps: string }) => (
  <span className={styles.meter} aria-hidden="true">
    <i
      className={Number(bps) > 0 ? styles.above : styles.below}
      style={{ width: `${Math.min(50, Math.abs(Number(bps)) / 100)}%` }}
    />
  </span>
);

export default async function ExagiumPage() {
  // A deployment without the Carat service has no router.
  if (!process.env.CARAT_API_URL) notFound();
  const [totals, records, feed] = await Promise.all([
    getRouterTotals(),
    getFillRecords(),
    getExecutedPrices(),
  ]);
  const fills: (FillRecord & { team: boolean })[] = records
    ? [
        ...records.fills.map((fill) => ({ ...fill, team: false })),
        ...records.teamFills.map((fill) => ({ ...fill, team: true })),
      ]
        .sort((a, b) => b.hour.localeCompare(a.hour))
        .slice(0, SHOWN)
    : [];
  const points = (feed?.points ?? [])
    .filter((point) => point.priceMicroPerHour !== null)
    .reverse()
    .slice(0, SHOWN);

  // The newest fill from outside the team is weighed; with none, the newest of the team's.
  const latest = records?.fills[0] ?? records?.teamFills[0];
  const weighing = latest
    ? {
        label: `Latest ${records?.fills[0] ? "" : "team "}fill, ${latest.gpu} on ${latest.vendor}`,
        paid: price(latest.priceMicroPerHour),
        gri: price(latest.griMicroPerHour),
        vsGriBps: Number(latest.vsGriBps),
      }
    : null;

  return (
    <div className={`${ui.page} ${styles.page}`}>
      <div className={`${styles.wrap} ${styles.hero}`}>
        <div>
          <p className="label">
            <b style={{ color: "var(--em)" }}>■</b> EXAGIUM, BY CARAT
          </p>
          <h1>
            Nothing paid until it&apos;s weighed
            <span style={{ color: "var(--em)" }}>.</span>
          </h1>
          <p className={styles.lead}>
            The compute router that checks every GPU offer against GRI before
            your agent pays, and publishes what was actually paid after.
          </p>
          <div className={styles.actions}>
            <ButtonLink href="/carat#agent-session" primary>
              Set up an agent
            </ButtonLink>
            <ButtonLink href="/carat/docs#hosted">Read the docs</ButtonLink>
          </div>
        </div>
        <Scale fill={weighing} />
      </div>

      <section className={styles.band}>
        <div className={styles.wrap}>
          <h2>Since launch</h2>
          {totals ? (
            <dl className={styles.totals}>
              <div className={styles.lead_total}>
                <dt>Fills</dt>
                <dd>
                  {formatInt(totals.fills)}
                  <small>
                    {formatInt(totals.teamFills)} of them by the team
                  </small>
                </dd>
              </div>
              <div>
                <dt>USDG paid to vendors</dt>
                <dd>{(Number(totals.usdgPaidMicro) / 1e6).toFixed(2)}</dd>
              </div>
              <div>
                <dt>GPU-hours</dt>
                <dd>{(Number(totals.gpuSeconds) / 3600).toFixed(2)}</dd>
              </div>
              <div>
                <dt>Against GRI</dt>
                <dd>
                  {totals.medianVsGriBps === null
                    ? "–"
                    : percent(totals.medianVsGriBps)}
                  <small>median, team fills left out</small>
                </dd>
              </div>
              <div>
                <dt>Hosted routes</dt>
                <dd>
                  {formatInt(totals.agentRoutes)}
                  <small>since 18 Dec, team test included</small>
                </dd>
              </div>
              <div>
                <dt>Failovers saved</dt>
                <dd>
                  {formatInt(totals.failoversSaved)}
                  <small>since 18 Dec, team test included</small>
                </dd>
              </div>
              <div>
                <dt>Agents</dt>
                <dd>{formatInt(totals.agents)}</dd>
              </div>
            </dl>
          ) : (
            <p>Totals are not published yet.</p>
          )}
        </div>
      </section>

      <div className={styles.wrap}>
        <section className={styles.section}>
          <h2>One route</h2>
          <ol className={styles.route}>
            <li>
              <h3>Weigh the offer</h3>
              <p>
                Against GRI and your rules. With no offer under them, you get
                the best quote and nothing is bought.
              </p>
            </li>
            <li>
              <h3>Fail over first</h3>
              <p>
                A vendor with no price in 10 seconds, or that refuses the
                payment, is skipped before money moves. Three failures in an
                hour pause it.
              </p>
            </li>
            <li>
              <h3>Pay and start</h3>
              <p>
                USDG goes to the vendor, plus a 2% Carat fee. The wallet pulls
                only what the session on chain allows.
              </p>
            </li>
            <li>
              <h3>Publish the fill</h3>
              <p>
                Hour, GPU, vendor, price and GRI. No wallet, agent, budget or
                job content.
              </p>
            </li>
          </ol>
        </section>

        <section className={styles.section}>
          <h2>Executed prices, GRI-X</h2>
          <p>
            What was paid, beside GRI and never mixed into it. An hour needs{" "}
            {feed?.minFillsPerHour ?? 3} fills of a GPU class from outside the
            team to show a value.
          </p>
          {points.length > 0 ? (
            <DataTable caption="Hours with a value, newest first">
              <thead>
                <tr>
                  <th scope="col">Hour (UTC)</th>
                  <th scope="col">GPU</th>
                  <th scope="col">Paid USDG/h</th>
                  <th scope="col">GRI USD/h</th>
                  <th scope="col">vs GRI</th>
                </tr>
              </thead>
              <tbody>
                {points.map((point) => (
                  <tr key={`${point.hour}-${point.gpu}`}>
                    <td>{formatUtc(point.hour)}</td>
                    <td>{point.gpu}</td>
                    <td>{price(point.priceMicroPerHour as string)}</td>
                    <td>{price(point.griMicroPerHour as string)}</td>
                    <td>
                      <Meter bps={point.vsGriBps as string} />
                      {percent(point.vsGriBps as string)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <p>
              {feed
                ? "No hour has a value yet."
                : "The feed is not published yet."}
            </p>
          )}
        </section>

        <section className={styles.section}>
          <h2>Proof of Fill</h2>
          {fills.length > 0 ? (
            <DataTable caption={`Latest ${fills.length} fills`}>
              <thead>
                <tr>
                  <th scope="col">Hour (UTC)</th>
                  <th scope="col">GPU</th>
                  <th scope="col">Vendor</th>
                  <th scope="col">Paid USDG/h</th>
                  <th scope="col">vs GRI</th>
                  <th scope="col">By</th>
                </tr>
              </thead>
              <tbody>
                {fills.map((fill, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: two fills can be alike in every field
                  <tr key={i}>
                    <td>{formatUtc(fill.hour)}</td>
                    <td>{fill.gpu}</td>
                    <td>{fill.vendor}</td>
                    <td>{price(fill.priceMicroPerHour)}</td>
                    <td>
                      <Meter bps={fill.vsGriBps} />
                      {percent(fill.vsGriBps)}
                    </td>
                    <td>{fill.team ? "team" : "user"}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <p>{records ? "No fill yet." : "Records are not published yet."}</p>
          )}
        </section>
      </div>

      <div className={`${styles.wrap} ${styles.call}`}>
        <div>
          <h2>Call it once</h2>
          <pre>
            <code>
              npx -y siliqua-carat route &lt;gpu&gt; &lt;hours&gt; &lt;public
              key file&gt;
            </code>
          </pre>
          <p>
            Hosted agents call <code>route</code> over MCP, or{" "}
            <code>POST https://api.siliqua.tech/v1/route</code>.
          </p>
          <Notice tone="danger">
            The contracts are not audited and the operators are one team. For a
            hosted agent, Carat holds the wallet key on its server, within the
            session limit you give. A paid rental cannot be undone.
          </Notice>
        </div>
        <Image
          src="/carat-mascot.png"
          alt="Carat, the robot mascot, carrying a GPU pack"
          width={1254}
          height={1254}
          sizes="280px"
        />
      </div>
    </div>
  );
}
