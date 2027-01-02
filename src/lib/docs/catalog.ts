import { getCollection, type CollectionEntry } from "astro:content";

import { compareDocFiles } from "../versions/helpers";
import { compressVersions } from "../versions/transform";
import type { BedrockVersions } from "../versions/types";
import { prepareDoc } from "./process";
import { readDocInput, readProcessedDoc } from "./read";
import { getTaggedFiles } from "./tagged";

type Page = CollectionEntry<"docs">["data"];

export async function getDocPages() {
  const entries = await getCollection("docs");
  if (!entries.length) throw new Error("Empty docs collection");
  return entries.map(({ data }) => data);
}

export async function loadPage(page: Page) {
  const { locale, major, minor, file, tags } = page;
  const doc = { major, minor, file };
  if (import.meta.env.DEV) {
    return prepareDoc(await readDocInput(doc), doc, tags.length > 0);
  }
  return readProcessedDoc(doc, locale);
}

export async function getNavigation() {
  const pages = await getDocPages();
  const versions: BedrockVersions = {};
  for (const { major, minor, file } of pages) {
    versions[major] ??= {};
    (versions[major][minor] ??= []).push(file);
  }
  // The collection does not keep the manifest's file order.
  for (const minors of Object.values(versions)) {
    for (const files of Object.values(minors)) files.sort(compareDocFiles);
  }
  const { stable, beta } = getTaggedFiles(pages);
  return {
    versions: compressVersions(versions),
    tags: {
      stable: [stable.major, stable.minor],
      beta: [beta.major, beta.minor],
    },
  };
}

export async function getTaggedDocs() {
  return getTaggedFiles(await getDocPages());
}
