import { join } from "node:path";

import { expect, test } from "bun:test";
import { Parser } from "htmlparser2";

import { LIVE_URL } from "@lib/constants/env";
import { readDocSource } from "@lib/docs/read";
import { Locale } from "@lib/i18n";
import { getTags } from "@lib/tags";
import { bedrockVersionsInOrder } from "@lib/versions/helpers";

import { createDocsManifest } from "./scan";

const site = ".vercel/output/static";
const versions = createDocsManifest().versions[Locale.English]!;
const tags = await getTags(Locale.English);
const index = await Bun.file(join(site, "llms.txt")).text();

async function checkPage(directory: string, version: string) {
  const path = join(directory, "index.html");
  const html = await Bun.file(path).text();
  expect(html.includes(`"version":"${version}"`), path).toBe(true);
  const targets = new Set<string>();
  const groups = new Set<string>();
  const links = new Set<string>();
  const entries = new Set<string>();
  new Parser({
    onopentag(tag, attrs) {
      if (attrs.id) targets.add(attrs.id);
      if (tag !== "a") return;
      const classes = attrs.class?.split(" ");
      const header = classes?.includes("sidebar-title");
      if (!header && !classes?.includes("sidebar-id")) return;
      const id = decodeURIComponent(attrs.href.slice(1));
      if (header) entries.clear();
      const seen = header ? groups : entries;
      if (seen.has(id))
        throw new Error(`${path}: duplicate sidebar item #${id}`);
      seen.add(id);
      links.add(id);
    },
  }).end(html);
  for (const id of links)
    if (!targets.has(id)) throw new Error(`${path}: missing target #${id}`);
}

test("every archived page resolves its sidebar links without duplicate entries", async () => {
  for (const [major, minor, files] of bedrockVersionsInOrder(versions)) {
    for (const file of files) {
      await checkPage(join(site, "docs", major, minor, file), minor);
    }
  }
}, 180_000);

test("llms.txt links resolve and cover exactly the tagged Markdown pages", async () => {
  const listed: string[] = [];
  for (const line of index.split("\n")) {
    if (!line.startsWith("- [")) continue;
    const url = new URL(line.split("](")[1].split(")")[0]);
    const path = decodeURIComponent(url.pathname);
    expect(await Bun.file(join(site, path)).exists(), path).toBe(true);
    if (path.startsWith("/docs/")) listed.push(path);
  }
  const expected = Object.entries(tags).flatMap(([tag, [major, minor]]) =>
    versions[major][minor].map((file) => `/docs/${tag}/${file}.md`),
  );
  expect(listed.sort()).toEqual(expected.sort());
});

function examples(text: string) {
  return text
    .split("```")
    .filter((_, i) => i % 2 === 1)
    .map((block) =>
      block.startsWith("json\n") ? block.slice(5).trim() : block.trim(),
    );
}

for (const [tag, [major, minor]] of Object.entries(tags)) {
  test(`${tag} pages match release ${minor} and preserve source examples`, async () => {
    expect(index).toContain(`(${minor})`);
    for (const file of versions[major][minor]) {
      const path = join(site, "docs", tag, file);
      await checkPage(path, minor);
      const md = await Bun.file(path + ".md").text();
      const [, metadata] = md.split("---\n", 2);
      expect(Bun.YAML.parse(metadata), path).toMatchObject({
        title: expect.any(String),
        version: minor,
        channel: tag,
        source: `${LIVE_URL}/docs/${tag}/${encodeURIComponent(file)}`,
      });
      const source = await readDocSource({ major, minor, file });
      const fenced = new HTMLRewriter()
        .on("textarea", {
          element(e) {
            e.before("```json\n");
            e.removeAndKeepContent();
            e.after("```");
          },
        })
        .transform(source);
      expect(examples(md), path).toEqual(examples(fenced));
    }
  });
}
