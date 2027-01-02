import { existsSync } from "node:fs";

import { defineCollection } from "astro:content";
import { z } from "astro/zod";

import { DOCS_MANIFEST_PATH } from "./lib/docs/constants";
import { getLastModified, lastModifiedFor } from "./lib/docs/lastmod";
import { getDocKey } from "./lib/docs/paths";
import { readDocDigests } from "./lib/docs/read";
import { Locale } from "./lib/i18n";
import { Tag } from "./lib/types";
import { listDocs } from "./lib/versions/list";

const docs = defineCollection({
  loader: async () => {
    // Astro can sync types before Turbo runs docs:manifest on a fresh checkout.
    if (!existsSync(DOCS_MANIFEST_PATH)) return [];

    const [pages, digests] = await Promise.all([
      listDocs(Locale.English),
      import.meta.env.DEV ? undefined : readDocDigests(),
    ]);
    const dates = getLastModified();

    return pages.map((page) => {
      const id = getDocKey(page);
      return {
        id,
        ...page,
        modified: lastModifiedFor(dates, page.major, page.minor, page.file),
        digest: digests?.[id],
      };
    });
  },
  schema: z.object({
    locale: z.enum(Locale),
    major: z.string(),
    minor: z.string(),
    file: z.string(),
    tags: z.array(z.enum(Tag)),
    modified: z.string().optional(),
    digest: z.string().optional(),
  }),
});

export const collections = { docs };
