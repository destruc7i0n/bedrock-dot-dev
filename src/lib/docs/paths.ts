import { join } from "path";

import type { Locale } from "../i18n";
import { PROCESSED_DOCS_PATH } from "./constants";
import type { DocIdentity } from "./types";

export const getDocKey = ({
  locale,
  major,
  minor,
  file,
}: DocIdentity & { locale: Locale }) => `${locale}/${major}/${minor}/${file}`;

export const getModulePath = ({ major, minor, file }: DocIdentity) =>
  join(
    major,
    minor,
    "metadata/doc_modules",
    `${file.toLowerCase().replaceAll(" ", "-")}.json`,
  );

export const getMetadataPath = ({ major, minor, file }: DocIdentity) =>
  file === "Addons"
    ? join(major, minor, "metadata/vanilladata_modules/mojang-blocks.json")
    : undefined;

export function getProcessedDocPath(
  doc: DocIdentity,
  locale: Locale,
  outputDir = PROCESSED_DOCS_PATH,
): string {
  return join(outputDir, getDocKey({ ...doc, locale }) + ".json");
}
