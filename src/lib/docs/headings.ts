export const headingLevels: ReadonlyMap<string, number> = new Map(
  ["h1", "h2", "h3", "h4", "h5", "h6"].map((name, i) => [name, i + 1]),
);

export function isHeading(tag: string) {
  return headingLevels.has(tag);
}
