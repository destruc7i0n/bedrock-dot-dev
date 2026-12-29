import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "bun:test";

import { getSiteDigest } from "./site-digest";

test("a shared CSS change invalidates pages, while archive edits stay local", async () => {
  const root = await mkdtemp(join(tmpdir(), "site-digest-"));
  try {
    for (const file of ["astro.config.ts", "tsconfig.json", "bun.lock"])
      await writeFile(join(root, file), "");
    await mkdir(join(root, "src/pages"), { recursive: true });
    const home = join(root, "src/pages/index.astro");
    await writeFile(home, "<div></div>");
    const original = getSiteDigest(root);
    await mkdir(join(root, "data/docs"), { recursive: true });
    await writeFile(join(root, "data/docs/Entities.html"), "new content");
    expect(getSiteDigest(root)).toBe(original);
    await writeFile(home, '<div class="p-12"></div>');
    expect(getSiteDigest(root)).not.toBe(original);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
