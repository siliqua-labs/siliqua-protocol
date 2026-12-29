import type { ReactNode } from "react";
import styles from "../app/carat/docs/page.module.css";
import { CopyButton } from "./CopyButton";

// Something to copy: a command, a sentence for the agent or a file.
export const Command = ({ children }: { children: string }) => (
  <div
    className={`${styles.command} ${children.includes("\n") ? styles.file : ""}`}
  >
    <pre>
      <code>{children}</code>
    </pre>
    <CopyButton text={children} />
  </div>
);

export const Rows = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className={styles.rows}>
    {rows.map(([name, meaning]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{meaning}</dd>
      </div>
    ))}
  </dl>
);
