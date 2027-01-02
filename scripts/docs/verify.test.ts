import { join } from "node:path";

import { expect, test } from "bun:test";
import { DomUtils, parseDocument, Parser } from "htmlparser2";

import { LIVE_URL } from "@lib/constants/env";
import { isHeading } from "@lib/docs/headings";
import {
  readComponentData,
  shownKeywords,
  type JsonSchema,
} from "@lib/docs/modules/component-data";
import { componentSections } from "@lib/docs/modules/components";
import { readModule } from "@lib/docs/modules/input";
import { createOutline, type ModuleNode } from "@lib/docs/modules/model";
import { isComponentPage } from "@lib/docs/paths";
import { readDocInput, readDocSource, readProcessedDoc } from "@lib/docs/read";
import type { DocIdentity } from "@lib/docs/types";
import { Locale } from "@lib/i18n";
import { getTags } from "@lib/tags";
import { bedrockVersionsInOrder } from "@lib/versions/helpers";
import { compressVersions } from "@lib/versions/transform";

import { findProblems } from "./problems";
import { createDocsManifest } from "./scan";

const site = ".vercel/output/static";
const versions = createDocsManifest().versions[Locale.English]!;
const tags = await getTags(Locale.English);
const index = await Bun.file(join(site, "llms.txt")).text();

test("the collection preserves version aliases, filename spelling and chooser order", async () => {
  const navigation = await Bun.file(join(site, "static/versions.json")).json();
  expect(navigation).toEqual({ versions: compressVersions(versions), tags });
});

async function checkPage(directory: string, doc: DocIdentity) {
  const path = join(directory, "index.html");
  const html = await Bun.file(path).text();
  expect(html.includes(`"version":"${doc.minor}"`), path).toBe(true);
  const targets = new Map<string, number>();
  const links = new Set<string>();
  new Parser({
    onopentag(tag, attrs) {
      if (attrs.id !== undefined) {
        if (!attrs.id) throw new Error(`${path}: empty ID`);
        if (targets.has(attrs.id))
          throw new Error(`${path}: duplicate ID #${attrs.id}`);
        targets.set(attrs.id, targets.size);
      }
      if (tag !== "a") return;
      const classes = attrs.class?.split(/\s+/) ?? [];
      const header = classes.includes("sidebar-title");
      if (!header && !classes.includes("sidebar-id")) return;
      const id = decodeURIComponent(attrs.href.slice(1));
      if (links.has(id))
        throw new Error(`${path}: duplicate sidebar item #${id}`);
      links.add(id);
    },
  }).end(html);
  expect(links.size, path).toBeGreaterThan(0);
  let previous = -1;
  for (const id of links) {
    const position = targets.get(id);
    if (position === undefined)
      throw new Error(`${path}: missing target #${id}`);
    if (position <= previous)
      throw new Error(`${path}: out-of-order link #${id}`);
    previous = position;
  }
}

test("each sidebar follows the article and links to unique targets", async () => {
  for (const [major, minor, files] of bedrockVersionsInOrder(versions)) {
    for (const file of files) {
      const path = join(site, "docs", major, minor, file);
      await checkPage(path, { major, minor, file });
    }
  }
}, 180_000);

test("MoLang query names have working permalinks in every version", async () => {
  for (const [major, minor, files] of bedrockVersionsInOrder(versions)) {
    const file = files.find((name) => name.toLowerCase() === "molang");
    if (!file) continue;
    const source = await readDocSource({ major, minor, file });
    const rows = DomUtils.getElementsByTagName("tr", parseDocument(source));
    const queries = rows
      .map(
        (row) => DomUtils.getElementsByTagName("td", row.children, false, 1)[0],
      )
      .filter(
        (cell) =>
          cell?.name === "td" &&
          cell.children.every((child) => child.type === "text"),
      )
      .map((cell) => DomUtils.textContent(cell).trim())
      .filter((name) => name.startsWith("query.") && name.length > 6);
    const html = await Bun.file(
      join(site, "docs", major, minor, file, "index.html"),
    ).text();
    const links = DomUtils.getElementsByTagName(isHeading, parseDocument(html))
      .filter((h) => DomUtils.textContent(h).startsWith("query."))
      .map((h) => {
        const link = DomUtils.getElementsByTagName("a", h)[0];
        expect(link?.attribs.href, minor).toBe(
          "#" + encodeURIComponent(h.attribs.id),
        );
        return DomUtils.textContent(h).slice(0, -1);
      });
    expect(links, minor).toEqual(queries);
  }
}, 60_000);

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
      const doc = { major, minor, file };
      await checkPage(path, doc);
      const md = await Bun.file(path + ".md").text();
      const [, metadata] = md.split("---\n", 2);
      expect(Bun.YAML.parse(metadata), path).toMatchObject({
        title: expect.any(String),
        version: minor,
        channel: tag,
        source: `${LIVE_URL}/docs/${tag}/${encodeURIComponent(file)}`,
      });
      const processed = await readProcessedDoc(doc, Locale.English);
      expect(typeof processed.markdown, path).toBe("string");
      expect(md.endsWith("\n\n" + processed.markdown), path).toBe(true);
      if (processed.module) continue;
      const source = await readDocSource(doc);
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

test("current pages use the new renderer and all of their data", async () => {
  const releases = Object.values(tags).map(([major, minor]) =>
    findProblems(major, minor, versions[major][minor]),
  );
  expect((await Promise.all(releases)).flat()).toEqual([]);
});

const keywords = new Set<string>([
  ...shownKeywords,
  ...["$ref", "oneOf", "properties", "required", "items"],
  "additionalProperties",
]);
// Mojang's schemas also have these and "x-" hints, but the pages don't show them.
const unshown = new Set([
  "$metaProperties",
  "maxProperties",
  "minProperties",
  "propertyNames",
]);

function checkSchema(schema: JsonSchema, path: string, nested = false) {
  // Only definitions can list the fields of an object.
  if (nested && schema.properties)
    throw new Error(`${path}: object without a definition`);
  for (const key of Object.keys(schema))
    if (!keywords.has(key) && !unshown.has(key) && !key.startsWith("x-"))
      throw new Error(`${path}: unknown schema keyword ${key}`);
  const { oneOf = [], properties = {}, items, additionalProperties } = schema;
  for (const option of oneOf) checkSchema(option, path, nested);
  const inner = [...Object.values(properties), items];
  if (typeof additionalProperties === "object")
    inner.push(additionalProperties);
  for (const child of inner) if (child) checkSchema(child, path, true);
}

function checkKept(before: ModuleNode, after: ModuleNode, path: string) {
  const { nodes = [], ...content } = before;
  expect(after, path).toMatchObject(content);
  nodes.forEach((node, i) => {
    const { name = i } = node;
    checkKept(node, after.nodes![i], `${path} > ${name}`);
  });
}

test("schemas only add to the docs, and have no unknown parts", async () => {
  for (const [major, minor, files] of bedrockVersionsInOrder(versions)) {
    for (const file of files.filter(isComponentPage)) {
      const doc = { major, minor, file };
      const { module, metadata } = await readDocInput(doc);
      if (!module || !metadata) continue;
      const path = `${minor}/${file}`;
      const { page } = createOutline(file, readModule(module, doc));
      const original = structuredClone(page);
      componentSections(page, doc, readComponentData(metadata));
      checkKept(original, page, path);
      const schema: JsonSchema = JSON.parse(metadata.schemas ?? "{}");
      for (const [name, definition] of Object.entries(schema.definitions ?? {}))
        checkSchema(definition, `${path} > ${name}`);
      for (const [name, entry] of Object.entries(schema.properties ?? {}))
        if (!entry.$ref && Object.keys(entry).join() !== "description")
          throw new Error(`${path} > ${name}: component without a definition`);
    }
  }
}, 60_000);
