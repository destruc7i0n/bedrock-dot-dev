import { readFile } from "fs/promises";

import { DOCS_MANIFEST_PATH } from "../docs/constants";
import type { Locale } from "../i18n";
import { getTags } from "../tags";
import { TagValues } from "../types";
import { areVersionsEqual, bedrockVersionsInOrder } from "./helpers";
import type { BedrockVersions, BedrockVersionsFile } from "./types";

// Cached for this process; restart development after adding or deleting docs.
let manifest: Promise<BedrockVersionsFile> | undefined;

function readDocsManifest(): Promise<BedrockVersionsFile> {
  manifest ??= readFile(DOCS_MANIFEST_PATH, "utf-8")
    .then((fileContents) => JSON.parse(fileContents) as BedrockVersionsFile)
    .catch((error) => {
      manifest = undefined;
      throw new Error(
        "Could not read docs manifest. Run bun run dev or bun run build.",
        {
          cause: error,
        },
      );
    });
  return manifest;
}

async function getVersions(locale: Locale): Promise<BedrockVersions> {
  return (await readDocsManifest()).versions[locale] ?? {};
}

export async function listDocs(locale: Locale) {
  const [versions, tags] = await Promise.all([
    getVersions(locale),
    getTags(locale),
  ]);
  return [...bedrockVersionsInOrder(versions)].flatMap(
    ([major, minor, files]) => {
      const aliases = TagValues.filter((tag) =>
        areVersionsEqual([major, minor], tags[tag]),
      );
      return files.map((file) => ({
        locale,
        major,
        minor,
        file,
        tags: aliases,
      }));
    },
  );
}
