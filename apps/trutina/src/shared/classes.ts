export const CLASSES: Array<[slug: string, label: string]> = [
  ["h100", "H100"],
  ["h200", "H200"],
  ["b200", "B200"],
  ["b300", "B300"],
  ["a100", "A100"],
  ["4090", "RTX 4090"],
];

export function classLabel(slug: string): string {
  return CLASSES.find(([s]) => s === slug)?.[1] ?? slug;
}
