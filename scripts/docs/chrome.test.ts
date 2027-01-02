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
        // The doc cuts off anything wider, so the page itself never scrolls.
        const doc = document.querySelector(".docs-content")!;
        return doc.scrollWidth - doc.clientWidth;
      });
      if (extra > 0) wide.push(`${file}: ${extra}px too wide`);
    }
    expect(wide).toEqual([]);
  }, 60_000);

test("a type opens in place and Escape closes it", async () => {
  const { open, view, run, count } = browser;
  await open("beta/Item");
  const type = await mark(".module-type-link[aria-expanded]");
  await view.click(type);
  await count(".module-type", 1);
  expect(
    await run(
      () => document.querySelector<HTMLElement>(".module-type")!.innerText,
    ),
  ).not.toBe("");
  await view.press("Escape");
  await count(".module-type", 0);
});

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

test("names, default and allowed values are copied on click", async () => {
  const { open, run } = browser;
  await open("beta/Entities");
  const { copied, shown, marked } = await run(async () => {
    const copied: string[] = [];
    navigator.clipboard.writeText = async (text) => void copied.push(text);
    const values = [
      ".module-field .module-label",
      ".default > .module-value",
      ".module-long-default .copy-snippet",
      ".module-field .module-facts .module-value",
    ].map((selector) => document.querySelector<HTMLElement>(selector)!);
    const marked: boolean[] = [];
    for (const value of values) {
      value.click();
      await Promise.resolve();
      marked.push(value.matches(".copied"));
    }
    return {
      copied,
      marked,
      shown: values.map(
        (value) => value.textContent || value.nextElementSibling!.textContent,
      ),
    };
  });
  const [name, first, block, last] = shown;
  expect(copied).toEqual([name, first, block, last!.slice(1, -1)]);
  expect(marked).toEqual([true, true, true, true]);
});

test("double-clicking a component selects its whole name", async () => {
  const { open, view, run } = browser;
  await open("beta/Entities");
  const name = await mark("summary .module-label");
  await view.click(name, { clickCount: 2 });
  const [selected, label] = await run(() => [
    getSelection()!.toString(),
    document.querySelector("[data-test]")!.textContent,
  ]);
  expect(selected).toBe(label);
});

test("strings are copied without the quotes they don't need", async () => {
  const { open, run } = browser;
  await open("beta/Entities");
  const copied = await run(() => {
    const copied: string[] = [];
    navigator.clipboard.writeText = async (text) => void copied.push(text);
    const value = document.querySelector<HTMLElement>(
      ".default > .module-value",
    )!;
    for (const text of ['"circle"', '""', '"1"', '"true"', '"a", "b"', "1"]) {
      value.textContent = text;
      value.click();
    }
    return copied;
  });
  expect(copied).toEqual(["circle", '""', '"1"', '"true"', '"a", "b"', "1"]);
});

test("a list of values keeps the quotes that its strings need", async () => {
  const { open, run } = browser;
  await open("beta/Entities");
  const shown = await run(() => {
    const list = document.createElement("module-values");
    list.innerHTML = 'Values <code>"", "1", "true", "move", 2</code>';
    document.querySelector("module-doc")!.append(list);
    list.querySelector("summary")!.click();
    return new Promise<string[]>((resolve) =>
      setTimeout(() => {
        const buttons = list.querySelectorAll("button");
        resolve(Array.from(buttons, (button) => button.textContent!));
      }, 100),
    );
  });
  expect(shown.sort()).toEqual(['""', '"1"', '"true"', "2", "move"]);
});

test("each shape of a type is a tab that shows only its own fields", async () => {
  const { open, view, run } = browser;
  await open("beta/Item");
  const fields = () =>
    run(() =>
      document
        .querySelector("[data-test]")!
        .closest(".module-choices")!
        .parentElement!.querySelector(":scope > .module-fields")!
        .checkVisibility(),
    );
  const tab = await mark(
    ".module-choices:has(> .with-fields.selected) > .module-choice:not(.selected) > button",
  );
  expect(await fields()).toBe(true);
  await view.click(tab);
  expect(await fields()).toBe(false);
});

test("a link to a field closes the type open in its place", async () => {
  const { open, view, run, count } = browser;
  await open("beta/Blocks");
  const tab = await mark(
    ".module-choices:has(> .with-fields) > .module-choice > a[aria-expanded]",
  );
  await view.click(tab);
  await count("[data-test][aria-expanded=true]", 1);
  await run(() => {
    const type = document
      .querySelector("[data-test]")!
      .closest(".module-choices")!.parentElement!;
    location.hash = type.querySelector(":scope > .module-fields [id]")!.id;
  });
  await count("[data-test][aria-expanded=true]", 0);
  await count(".module-field > .module-type", 0);
});

test("deep fields scroll sideways on a phone", async () => {
  const { open, run } = browser;
  await open("beta/Entities", 320);
  await mark(".module-field .module-field .module-field");
  const scrolled = await run(() => {
    let fields = document.querySelector("[data-test]")!;
    while (fields.parentElement!.closest(".module-fields"))
      fields = fields.parentElement!.closest(".module-fields")!;
    fields.scrollLeft = 1000;
    return fields.scrollLeft;
  });
  expect(scrolled).toBeGreaterThan(0);
});

test("a linked field stays in view while the page opens, until the reader scrolls", async () => {
  const { open, view, run } = browser;
  await open("beta/Blocks", 800);
  const id = await run(() => {
    const fields = document.querySelectorAll(".module-field h4[id]");
    return encodeURIComponent(fields[fields.length >> 1].id);
  });
  await open(`beta/Blocks#${id}`, 800);
  const resize = async (width: number) => {
    await view.resize(width, 900);
    return run(async () => {
      for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
      return Math.round(
        document.querySelector(":target")!.getBoundingClientRect().top,
      );
    });
  };
  // Chrome would otherwise hold the position itself, unlike Safari.
  await run(() => {
    document.documentElement.style.overflowAnchor = "none";
  });
  const top = await resize(800);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThan(200);
  expect(await resize(600)).toBe(top);
  await view.scroll(0, 100);
  expect(await resize(800)).not.toBe(top);
});

const navigate = (path: string) =>
  browser.run(
    (path) =>
      new Promise<void>((resolve) => {
        document.addEventListener("astro:page-load", () => resolve(), {
          once: true,
        });
        const link = document.createElement("a");
        link.href = path;
        document.body.append(link);
        link.click();
      }),
    path,
  );

test("the theme applies at once and stays on the next page", async () => {
  const { open, run, count } = browser;
  await open("stable/Blocks");
  for (const theme of ["dark", "light"]) {
    await run((theme) => {
      const select =
        document.querySelector<HTMLSelectElement>("mode-select select")!;
      select.value = theme;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, theme);
    await count(`html.${theme}`, 1);
    await navigate("/docs/stable/Item");
    await count(`html.${theme}`, 1);
    await count(`mode-select #icon-${theme}:not(.hidden)`, 1);
    expect(
      await run(
        () =>
          document.querySelector<HTMLSelectElement>("mode-select select")!
            .value,
      ),
    ).toBe(theme);
  }
  await run(() => localStorage.removeItem("theme"));
}, 30_000);

test("the sidebar on a phone locks the page and still works after a link", async () => {
  const { view, open, run, count } = browser;
  const scroll = () => run(() => Math.round(window.scrollY));
  await open("stable/Blocks", 390);
  for (const path of ["/docs/stable/Item", "/docs/stable/Blocks"]) {
    await run(() => window.scrollTo({ top: 900, behavior: "instant" }));
    await view.click("#sidebar-toggle");
    await count(".sidebar.open", 1);
    await count('body[style*="fixed"]', 1);
    await run(() =>
      document.querySelector<HTMLElement>(".sidebar-mask")!.click(),
    );
    await count(".sidebar.open", 0);
    await count('body[style*="fixed"]', 0);
    expect(await scroll()).toBe(900);

    await view.click("#sidebar-toggle");
    await count(".sidebar.open", 1);
    await navigate(path);
    await count(".sidebar.open", 1);
    await view.click("#sidebar-toggle");
    await count('body[style*="fixed"]', 0);
    expect(await scroll()).toBe(0);
  }
}, 30_000);

test("back to top shows after scrolling, also on the next page", async () => {
  const { view, open, run, count } = browser;
  await open("stable/Blocks", 390);
  for (const path of ["/docs/stable/Item", "/docs/stable/Blocks"]) {
    await count("#back-to-top.visible", 0);
    await run(() => window.scrollTo({ top: 900, behavior: "instant" }));
    await count("#back-to-top.visible", 1);
    await view.click("#back-to-top");
    await count("#back-to-top.visible", 0);
    await navigate(path);
  }
}, 30_000);
