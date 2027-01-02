import type { APIRoute } from "astro";

import { SitemapStream, streamToPromise } from "sitemap";

import { LIVE_URL } from "@lib/constants/env";
import { getDocPages } from "@lib/docs/catalog";
import { docPath } from "@lib/docs/urls";
import { Tag } from "@lib/types";
import { compareDocFiles } from "@lib/versions/helpers";

export const prerender = true;

export const GET: APIRoute = async () => {
  const stream = new SitemapStream({ hostname: LIVE_URL });

  stream.write({ url: "/", changefreq: "weekly", priority: 0.8 });
  stream.write({ url: "/packs", changefreq: "weekly", priority: 0.5 });

  const pages = await getDocPages();
  pages.sort((a, b) => compareDocFiles(a.file, b.file));

  for (const tag of [Tag.Stable, Tag.Beta]) {
    for (const { file, tags, modified } of pages) {
      if (!tags.includes(tag)) continue;
      stream.write({
        url: docPath(tag, file),
        changefreq: "weekly",
        priority: 0.8,
        lastmod: modified,
      });
    }
  }

  stream.end();

  return new Response((await streamToPromise(stream)).toString(), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
