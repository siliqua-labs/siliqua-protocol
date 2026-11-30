import styles from "./SceneHero.module.css";

// A few labelled rules under a page title, one per row.
export function HeroFacts({
  items,
}: {
  items: [term: string, text: string][];
}) {
  return (
    <dl className={styles.facts}>
      {items.map(([term, text]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}
