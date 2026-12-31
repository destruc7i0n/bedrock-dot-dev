import { expect, test } from "bun:test";

import { Locale } from "@lib/i18n";
import { getOgIconName } from "@lib/og-image";

import { createDocsManifest } from "./scan";

test("every page has OG artwork or an intentional text-only layout", async () => {
  const versions = createDocsManifest().versions[Locale.English]!;
  const topics = Object.values(versions).flatMap((major) =>
    Object.values(major).flat(),
  );
  const names = new Set(["home", "packs", "404", ...topics.map(getOgIconName)]);
  for (const name of names) {
    if (name === "atmospherics" || name === "molang") continue;
    const path = `assets/og/${name}.png`;
    expect(await Bun.file(path).exists(), path).toBe(true);
  }
});
