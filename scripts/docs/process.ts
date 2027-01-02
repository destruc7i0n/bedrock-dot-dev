import { Locale } from "@lib/i18n";
import { listDocs } from "@lib/versions/list";

import { processDocs, resolveWorkerCount } from "./pool";

const main = async () => {
  const pages = (await Promise.all(Object.values(Locale).map(listDocs))).flat();
  const docs = pages.map(({ tags, ...page }) => ({
    ...page,
    withMarkdown: tags.length > 0,
  }));

  const { cached, processed, modules } = await processDocs(docs, {
    workers: resolveWorkerCount(process.env.DOCS_WORKERS),
    cacheDir: process.env.DOCS_CACHE_DIR || undefined,
  });

  console.log(
    `processed ${processed} documentation files, reused ${cached} from cache (${modules} from modules)`,
  );
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
