import type { APIRoute } from "astro";

import { LIVE_URL } from "@lib/constants/env";
import { getTaggedDocs } from "@lib/docs/catalog";
import { docMarkdownPath } from "@lib/docs/urls";
import { t } from "@lib/i18n";
import { SEARCH, WHEN_TO_USE } from "@lib/markdown";
import { Tag } from "@lib/types";

export const prerender = true;

// https://llmstxt.org
const section = (heading: string, version: string, tag: Tag, files: string[]) =>
  [
    `## ${heading} (${version})`,
    "",
    ...files.map(
      (file) => `- [${file}](${LIVE_URL}${docMarkdownPath(tag, file)})`,
    ),
  ].join("\n");

export const GET: APIRoute = async () => {
  const { stable, beta } = await getTaggedDocs();

  const body = [
    "# bedrock.dev",
    "",
    `> ${t("page.home.website_description")}. ${t("page.home.website_blurb")} This file indexes the stable and preview documentation in markdown.`,
    "",
    WHEN_TO_USE,
    "",
    SEARCH,
    "",
    section("Stable", stable.minor, Tag.Stable, stable.files),
    "",
    section("Preview", beta.minor, Tag.Beta, beta.files),
    "",
    "## Optional",
    "",
    `- [Version and file manifest](${LIVE_URL}/static/docs.json): every documented game version and the files available for each. These versioned pages are HTML only, markdown twins exist for stable and preview only`,
    `- [Template packs archive](${LIVE_URL}/packs.md): Mojang's default behavior and resource packs, per version`,
    `- [Sitemap](${LIVE_URL}/sitemap.xml)`,
    "",
  ].join("\n");

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
