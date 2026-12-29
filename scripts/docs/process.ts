import { Locale } from "@lib/i18n";
import { bedrockVersionsInOrder } from "@lib/versions/helpers";
import { readDocsManifest } from "@lib/versions/list";

import { processDocs, resolveWorkerCount } from "./pool";

const main = async () => {
  const manifest = await readDocsManifest();
  const docs = Object.values(Locale).flatMap((locale) =>
    [...bedrockVersionsInOrder(manifest.versions[locale] ?? {})].flatMap(
      ([major, minor, files]) =>
        files.map((file) => ({ locale, major, minor, file })),
    ),
  );

  const { cached, processed } = await processDocs(docs, {
    workers: resolveWorkerCount(process.env.DOCS_WORKERS),
    cacheDir: process.env.DOCS_CACHE_DIR || undefined,
  });

  console.log(
    `processed ${processed} documentation files, reused ${cached} from cache`,
  );
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
