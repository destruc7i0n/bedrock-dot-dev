import type { APIRoute } from "astro";
import type { CollectionEntry } from "astro:content";

import { LIVE_URL } from "@lib/constants/env";
import { getDocPages, loadPage } from "@lib/docs/catalog";
import { docPath } from "@lib/docs/urls";
import { frontmatter, indexBanner } from "@lib/markdown";
import type { Tag } from "@lib/types";

export const prerender = true;

export async function getStaticPaths() {
  const pages = await getDocPages();
  return pages.flatMap((page) =>
    page.tags.map((tag) => ({
      params: { slug: `${tag}/${page.file}` },
      props: { page, tag },
    })),
  );
}

export const GET: APIRoute<{
  page: CollectionEntry<"docs">["data"];
  tag: Tag;
}> = async ({ props: { page, tag } }) => {
  const { minor, file } = page;
  const doc = await loadPage(page);
  if (doc.markdown === undefined)
    throw new Error(`Missing Markdown for ${minor}/${file}`);

  const meta = frontmatter({
    title: JSON.stringify(doc.title.title || file),
    version: minor,
    channel: tag,
    source: `${LIVE_URL}${docPath(tag, file)}`,
  });

  const banner = indexBanner(
    "Append `.md` to any /docs/stable/ or /docs/beta/ URL for markdown.",
  );

  return new Response(`${meta}\n\n${banner}\n\n${doc.markdown}`, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
