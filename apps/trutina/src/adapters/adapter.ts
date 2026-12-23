export interface PriceRow {
  /** Element the badge is placed after. */
  anchor: Element;
  /** GRI slug, for example h100. */
  slug: string;
  pricePerGpuHourMicroUsd: bigint;
}

export interface Adapter {
  name: string;
  /** Public pricing path only: never a login, billing or key page. */
  matches(url: URL): boolean;
  rows(doc: Document): PriceRow[];
}
