import { expect, test } from "bun:test";

import { getDocumentDescription, getDocumentTitle } from "../seo";
import { Tag } from "../types";
import { getLink } from "../util";
import { resolveFileName } from "../versions/helpers";
import { processDoc } from "./process";
import { readDocSource } from "./read";
import { getTaggedFiles } from "./tagged";

test("archive metadata uses the selected release when the source has an older version", async () => {
  const doc = { major: "1.21.0.0", minor: "1.21.80.25", file: "Entities" };
  const { title, headings, html } = processDoc(await readDocSource(doc), doc);
  const page = {
    name: title.title!,
    channel: { tag: null, major: doc.major, minor: doc.minor },
  };
  expect(title.version).toBe("1.21.80.24");
  expect(html).toContain("Version: 1.21.80.24");
  expect(getDocumentTitle(page)).toContain(doc.minor);
  expect(getDocumentDescription({ ...page, headings })).toContain(doc.minor);
});

test("only the current releases use the stable and beta aliases", () => {
  const tags = {
    stable: ["1.26.0.0", "1.26.70.3"],
    beta: ["1.27.0.0", "1.27.0.22"],
  };
  expect(getLink("1.26.0.0", "1.26.70.3", "Entities", tags)).toBe(
    "/docs/stable/Entities",
  );
  expect(getLink("1.27.0.0", "1.27.0.22", "Entity Events", tags)).toBe(
    "/docs/beta/Entity%20Events",
  );
  expect(getLink("1.26.0.0", "1.26.60.5", "Entities", tags)).toBe(
    "/docs/1.26.0.0/1.26.60.5/Entities",
  );
});

test("switching versions uses the destination's spelling before falling back", () => {
  expect(resolveFileName("MoLang", ["Blocks", "Molang"])).toBe("Molang");
  expect(resolveFileName("Molang", ["Blocks", "MoLang"])).toBe("MoLang");
  expect(resolveFileName("Volumes", ["Blocks", "Molang"])).toBe("Blocks");
});

test("collection aliases share a page and preserve the archive's filename ordering", () => {
  const version = { major: "1.27.0.0", minor: "1.27.0.22" };
  const pages = ["a", "MoLang", "Item", "Item Foo", "Client Biomes"].map(
    (file) => ({
      ...version,
      file,
      tags: [Tag.Stable, Tag.Beta],
    }),
  );
  const grouped = getTaggedFiles([
    ...pages,
    { ...version, minor: "1.27.0.20", file: "Old", tags: [] },
  ]);
  expect(grouped.stable).toEqual({
    ...version,
    files: ["Client Biomes", "Item Foo", "Item", "MoLang", "a"],
  });
  expect(grouped.beta).toEqual(grouped.stable);
  expect(() =>
    getTaggedFiles(pages.map((page) => ({ ...page, tags: [Tag.Stable] }))),
  ).toThrow("Missing stable or beta docs");
});
