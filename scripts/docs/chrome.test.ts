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

// Marks the first match and brings it into view, so a test can use any type or
// list on the page instead of one that a release may remove.
async function mark(selector: string) {
  await browser.run(async (selector) => {
    const element = document.querySelector<HTMLElement>(selector)!;
    let details = element.closest("details");
    while (details) {
      details.open = true;
      details = details.parentElement!.closest("details");
    }
    element.scrollIntoView({ block: "center" });
    // A click would miss an element that is still moving.
    for (let still = 0, top = NaN; still < 5;) {
      await new Promise(requestAnimationFrame);
      const next = element.getBoundingClientRect().top;
      still = next === top ? still + 1 : 0;
      top = next;
    }
    element.dataset.test = "";
  }, selector);
  return "[data-test]";
}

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

test("a list of values can be filtered", async () => {
  const { open, view, run, count } = browser;
  await open("beta/Entities");
  await view.click((await mark("module-values")) + " summary");
  await count(".value-list", 1);
  const last = await run(
    () => document.querySelector(".value-list > :last-child")!.textContent!,
  );
  await view.click("input[type=search]");
  await view.type(last.toUpperCase());
  const matches = await run(() =>
    Array.from(
      document.querySelectorAll(".value-list > *"),
      (e) => e.textContent!,
    ),
  );
  expect(matches).toContain(last);
  expect(matches.filter((value) => !value.includes(last))).toEqual([]);
  await view.press("Escape");
  await view.press("Escape");
  await count(".value-list", 0);
});
