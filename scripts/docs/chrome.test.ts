import { afterAll, beforeAll, expect, test } from "bun:test";

import { Locale } from "@lib/i18n";
import { getTags } from "@lib/tags";

import { openBrowser } from "./browser";
import { createDocsManifest } from "./scan";

const versions = createDocsManifest().versions[Locale.English]!;

let browser: Awaited<ReturnType<typeof openBrowser>>;
beforeAll(async () => {
  browser = await openBrowser();
}, 30_000);
afterAll(() => browser[Symbol.asyncDispose]());

for (const [tag, [major, minor]] of Object.entries(
  await getTags(Locale.English),
))
  test(`${tag} pages fit on a phone`, async () => {
    const { open, run } = browser;
    const wide: string[] = [];
    for (const file of versions[major][minor]) {
      await open(`${tag}/${encodeURIComponent(file)}`, 320);
      const extra = await run(() => {
        for (const details of document.querySelectorAll("details"))
          details.open = true;
        // Also lay out what isn't in view yet.
        document.head.append(
          Object.assign(document.createElement("style"), {
            textContent: "* { content-visibility: visible !important }",
          }),
        );
        // The article cuts off anything wider, so the page itself never scrolls.
        const article = document.querySelector(".docs-content")!;
        return article.scrollWidth - article.clientWidth;
      });
      if (extra > 0) wide.push(`${file}: ${extra}px too wide`);
    }
    expect(wide).toEqual([]);
  }, 60_000);
