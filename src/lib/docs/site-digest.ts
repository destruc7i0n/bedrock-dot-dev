import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// An unrelated page can change the shared Tailwind stylesheet's filename
// without changing the module graph Astro hashes for a documentation page.
export function getSiteDigest(root = process.cwd()) {
  const sources = new Bun.Glob("src/**/*").scanSync({
    cwd: root,
    onlyFiles: true,
    dot: true,
  });
  const hash = createHash("sha256");
  for (const path of [
    ...sources,
    "astro.config.ts",
    "bun.lock",
    "tsconfig.json",
  ].sort()) {
    const data = readFileSync(join(root, path));
    hash.update(JSON.stringify([path, data.length]));
    hash.update(data);
  }
  return hash.digest("hex");
}
