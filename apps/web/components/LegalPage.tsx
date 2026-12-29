import Link from "next/link";
import styles from "./LegalPage.module.css";
import ui from "./ui.module.css";

export type LegalSection = { heading: string } & (
  | { paragraphs: string[] }
  | { list: string[] }
);

export function LegalPage({
  title,
  back,
  sections,
}: {
  title: string;
  back?: { href: string; label: string };
  sections: LegalSection[];
}) {
  return (
    <div className={ui.page}>
      <div className={styles.column}>
        {back && (
          <p className={styles.back}>
            <Link href={back.href}>{back.label}</Link>
          </p>
        )}
        <h1>
          {title}
          <span style={{ color: "var(--em)" }}>.</span>
        </h1>
        {sections.map((s, i) => (
          <section key={s.heading}>
            <h2>
              {i + 1}. {s.heading}
            </h2>
            {"list" in s ? (
              <ul>
                {s.list.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            ) : (
              s.paragraphs.map((text) => <p key={text}>{text}</p>)
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
