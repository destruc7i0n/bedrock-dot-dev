import type { APIRoute } from "astro";

import { LIVE_URL } from "@lib/constants/env";
import { getTaggedDocs } from "@lib/docs/catalog";
import { docMarkdownPath } from "@lib/docs/urls";
import { t } from "@lib/i18n";
import { frontmatter, SEARCH, WHEN_TO_USE } from "@lib/markdown";
import { Tag } from "@lib/types";

export const prerender = true;

export const GET: APIRoute = async () => {
  const { stable, beta } = await getTaggedDocs();

  const links = (tag: Tag, files: string[]) =>
    files
      .map((file) => `- [${file}](${LIVE_URL}${docMarkdownPath(tag, file)})`)
      .join("\n");

  const meta = frontmatter({
    title: '"bedrock.dev"',
    source: `${LIVE_URL}/`,
  });

  const body = `${meta}

# bedrock.dev

${t("page.home.website_description")}. ${t("page.home.website_blurb")}

${WHEN_TO_USE}

${SEARCH}

## URL scheme

- \`/docs/stable/<file>\` - current stable release (${stable.minor})
- \`/docs/beta/<file>\` - current preview release (${beta.minor})
- \`/docs/<major>/<minor>/<file>\` - a specific version, e.g. \`/docs/${stable.major}/${stable.minor}/Entities\`
- \`/r/<file>\` and \`/b/<file>\` - shortcuts for stable and preview

## Stable (${stable.minor})

${links(Tag.Stable, stable.files)}

## Preview (${beta.minor})

${links(Tag.Beta, beta.files)}

## Other

- [Template packs archive](${LIVE_URL}/packs.md)
- [Version and file manifest](${LIVE_URL}/static/docs.json)
- [Full index for agents](${LIVE_URL}/llms.txt)
`;

  return new Response(body, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
