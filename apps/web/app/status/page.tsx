import type { Metadata } from "next";
import { DataTable, Notice } from "../../components/primitives";
import { RouterTotalsTable } from "../../components/RouterTotalsTable";
import ui from "../../components/ui.module.css";
import { getStatus } from "../../lib/api/client";
import type { StatusResponse } from "../../lib/api/types";
import { formatInt, formatUtc } from "../../lib/format";
import { getRouterTotals } from "../../lib/routerFeed";

export const metadata: Metadata = { title: "Status" };

type VendorHealth = {
  vendor: string;
  fills: number;
  failures: number;
  pausedUntil: number | null;
  paused: boolean;
};

const VENDOR_NAMES: Record<string, string> = {
  texel: "Texel",
  tensorgrid: "TensorGrid",
};

// Read from the Carat service by this server, never by the browser. A deployment without it has
// no vendor section; a service that does not answer says so on the page.
async function getVendorHealth(): Promise<VendorHealth[] | null | "failed"> {
  const base = process.env.CARAT_API_URL;
  if (!base) return null;
  try {
    const response = await fetch(`${base}/vendors`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`answered ${response.status}`);
    return ((await response.json()) as { vendors: VendorHealth[] }).vendors;
  } catch (error) {
    console.error("status: vendor health could not be read", error);
    return "failed";
  }
}

export default async function StatusPage() {
  const [status, vendors, totals] = await Promise.all([
    getStatus(),
    getVendorHealth(),
    getRouterTotals(),
  ]);
  return (
    <div className={ui.page}>
      <p className="label">
        <b style={{ color: "var(--em)" }}>■</b> STATUS
      </p>
      <h1>
        Every hour, or it shows<span style={{ color: "var(--em)" }}>.</span>
      </h1>
      <p>
        Publishing record of the GPU Rent Index, computed from the values
        finalized on chain. A value older than 3 hours counts as stale.
      </p>
      <Notice>
        <span className="label">Past incidents</span>
        <ul>
          <li>
            3 to 8 December 2026: no values published. The relayer ran out of
            gas.
          </li>
        </ul>
      </Notice>
      {status ? (
        <Record status={status} />
      ) : (
        <p style={{ marginTop: 24 }}>
          The status feed is not connected to this deployment yet.
        </p>
      )}
      {vendors && (vendors === "failed" || vendors.length > 0) && (
        <Vendors vendors={vendors} />
      )}
      {totals && (
        <div style={{ marginTop: 24 }}>
          <h2>Rentals, since launch</h2>
          <RouterTotalsTable totals={totals} />
          <p>
            Contracts are not audited. Operators are one team. Hosted routes are
            counted from the day the router began to log them.
          </p>
        </div>
      )}
    </div>
  );
}

function Vendors({ vendors }: { vendors: VendorHealth[] | "failed" }) {
  return (
    <div style={{ marginTop: 24 }}>
      <h2>GPU vendors</h2>
      <p>
        Carat skips a vendor that gives no price within 10 seconds, and pauses
        it for an hour after three failures inside an hour. The last 24 hours.
      </p>
      {vendors === "failed" ? (
        <p>The vendor feed did not answer. Try again in a minute.</p>
      ) : (
        <DataTable caption="Vendors">
          <thead>
            <tr>
              <th scope="col">Vendor</th>
              <th scope="col">State</th>
              <th scope="col">Fills</th>
              <th scope="col">Failures</th>
              <th scope="col">Fill rate</th>
            </tr>
          </thead>
          <tbody>
            {vendors.map((vendor) => {
              const attempts = vendor.fills + vendor.failures;
              return (
                <tr key={vendor.vendor}>
                  <td>{VENDOR_NAMES[vendor.vendor] ?? vendor.vendor}</td>
                  <td>
                    {vendor.paused
                      ? vendor.pausedUntil === null
                        ? "■ paused"
                        : `■ paused until ${formatUtc(new Date(vendor.pausedUntil).toISOString())}`
                      : "● taking rentals"}
                  </td>
                  <td>{formatInt(vendor.fills)}</td>
                  <td>{formatInt(vendor.failures)}</td>
                  <td>
                    {attempts === 0
                      ? "no attempts"
                      : `${Math.round((vendor.fills * 100) / attempts)}%`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
      <p>
        Fill rate is fills divided by fills plus failures. A failure is a vendor
        that gave no usable price or refused to start a paid rental. A rental
        refused by a user's own rules is not counted.
      </p>
    </div>
  );
}

function Record({ status }: { status: StatusResponse }) {
  return (
    <>
      <div style={{ marginTop: 24 }}>
        <p>
          Consecutive hours: hours published in a row since the last missing
          hour.
        </p>
        <DataTable caption="Indexes">
          <thead>
            <tr>
              <th scope="col">Index</th>
              <th scope="col">State</th>
              <th scope="col">Latest hour</th>
              <th scope="col">Unbroken since</th>
              <th scope="col">Consecutive hours</th>
            </tr>
          </thead>
          <tbody>
            {status.indexes.map((index) => (
              <tr key={index.indexLabel}>
                <td>{index.indexLabel}</td>
                <td>{index.fresh ? "● publishing" : "■ stale"}</td>
                <td>{formatUtc(index.latestSlot)}</td>
                <td>{index.fresh ? formatUtc(index.unbrokenSince) : "none"}</td>
                <td>{formatInt(index.unbrokenHours)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>

      <div style={{ marginTop: 24 }}>
        <DataTable caption="Missing hours, newest first">
          <thead>
            <tr>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Hours</th>
              <th scope="col">Indexes</th>
            </tr>
          </thead>
          <tbody>
            {status.incidents.map((i) => (
              <tr
                key={`${i.firstMissing}-${i.lastMissing}-${i.indexLabels.join()}`}
              >
                <td>{formatUtc(i.firstMissing)}</td>
                <td>
                  {i.lastMissing === null
                    ? "■ ongoing"
                    : formatUtc(i.lastMissing)}
                </td>
                <td>{formatInt(i.missingHours)}</td>
                <td>{i.indexLabels.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        {status.incidents.length === 0 ? (
          <p>No missing hours recorded.</p>
        ) : null}
      </div>
    </>
  );
}
