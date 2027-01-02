import type { BedrockVersions } from "./types";

// The archive sorts whole paths, including the extension: e.g. "Item Foo.html"
// comes before "Item.html". The first file is also the chooser's fallback.
export function compareDocFiles(a: string, b: string) {
  if (a === b) return 0;
  return `${a}.html` < `${b}.html` ? -1 : 1;
}

export const areVersionsEqual = (a: string[], b: string[]) =>
  a[0] === b[0] && a[1] === b[1];

export const getVersionParts = (version: string): number[] =>
  version.split(".").map(Number);

export function compareBedrockVersions(a: string, b: string) {
  const sa = getVersionParts(a);
  const sb = getVersionParts(b);
  for (let i = 0; i < 4; i++) {
    const na = sa[i];
    const nb = sb[i];
    if (na > nb) return -1;
    if (nb > na) return 1;
  }
  return 0;
}

// helper generator to sort and loop through all bedrock versions
export function* bedrockVersionsInOrder(
  versions: BedrockVersions,
): IterableIterator<[string, string, string[]]> {
  const majorVersions = Object.keys(versions).sort(compareBedrockVersions);
  for (const major of majorVersions) {
    const minorVersions = Object.keys(versions[major]).sort(
      compareBedrockVersions,
    );
    for (const minor of minorVersions) {
      const files = versions[major][minor];
      yield [major, minor, files];
    }
  }
}

export function isVersion(value?: string): boolean {
  const parts = value?.split(".");
  return (
    parts?.length === 4 &&
    parts.every(
      (part) =>
        part.length > 0 && [...part].every((ch) => ch >= "0" && ch <= "9"),
    )
  );
}

export function resolveFileName(file: string, available: string[]) {
  if (available.includes(file)) return file;
  const name = file.toLowerCase();
  return (
    available.find((candidate) => candidate.toLowerCase() === name) ??
    available[0]
  );
}
