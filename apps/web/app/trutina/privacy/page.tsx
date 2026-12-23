import type { Metadata } from "next";
import Link from "next/link";
import { DataTable } from "../../../components/primitives";
import ui from "../../../components/ui.module.css";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Trutina privacy policy",
  description:
    "What the Trutina Chrome extension reads, stores and sends. It collects no personal data.",
};

const PERMISSIONS = [
  [
    "Access to five pricing pages",
    "runpod.io, lambda.com, hyperstack.cloud, nebius.com and cloud.vast.ai. Trutina reads the price table text there and draws the badge.",
  ],
  ["Access to api.siliqua.tech", "Fetches the public GRI values."],
  [
    "storage",
    "Keeps the last GRI values and your price alerts on your device.",
  ],
  [
    "alarms",
    "Wakes the extension every 10 minutes to refresh GRI and once an hour to check your alerts.",
  ],
  [
    "notifications",
    "Shows one notification when GRI reaches a price line you set.",
  ],
] as const;

export default function TrutinaPrivacyPage() {
  return (
    <div className={`${ui.page} ${styles.page}`}>
      <div className={styles.wrap}>
        <p className="label">TRUTINA</p>
        <h1>Privacy policy</h1>
        <p className={styles.updated}>Last updated 23 December 2026</p>

        <p className={styles.lead}>
          Trutina collects no personal data. It reads GPU prices on a few
          pricing pages, compares them with GRI, and sends nothing about you or
          the pages you visit.
        </p>

        <h2>What it reads</h2>
        <p>
          On the five pricing pages listed below, a script reads the text of the
          GPU price table to place a badge beside each price. It does not read
          form fields, logins, billing pages or API key pages, and it only runs
          on the public pricing path of each site. What it reads stays in your
          browser.
        </p>

        <h2>What it sends</h2>
        <p>
          The extension requests the public GRI values from{" "}
          <code>api.siliqua.tech</code> about every 10 minutes. These requests
          carry no page address, no price you looked at and no identifier of
          yours. Like any web request, the server receives your IP address and
          the usual request headers. Trutina has no analytics, no tracking
          pixel, no account and no remote code. Install counts come from the
          Chrome Web Store dashboard, not from the extension.
        </p>

        <h2>What it stores</h2>
        <p>
          The last GRI values and the price alerts you create are stored in the
          extension&apos;s local storage on your device. They are never sent
          anywhere and are removed when you uninstall the extension.
        </p>

        <h2>Permissions and why</h2>
        <DataTable caption="Permissions Trutina asks for">
          <thead>
            <tr>
              <th>Permission</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map(([name, reason]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{reason}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <p>
          Trutina does not ask for access to all sites, your tabs, your browsing
          history, your cookies or your web requests.
        </p>

        <h2>Changes</h2>
        <p>
          If a later version changes what the extension reads or sends, this
          page changes first and the date above changes with it.
        </p>

        <p className={styles.back}>
          <Link href="/trutina">Back to Trutina</Link>
        </p>
      </div>
    </div>
  );
}
