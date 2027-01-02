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

export const componentPages = ["Item", "Blocks", "Entities"];
export const isComponentPage = (file: string) => componentPages.includes(file);

export function getMetadataPaths({ major, minor, file }: DocIdentity) {
  const folder = join(major, minor, "metadata");
  if (file === "Addons")
    return [join(folder, "vanilladata_modules/mojang-blocks.json")];
  if (!isComponentPage(file)) return [];
  const name = `${file.toLowerCase()}.json`;
  return [
    join(folder, "component_schemas", name),
    join(folder, "vanilla_components", name),
  ];
}

export function getProcessedDocPath(
  doc: DocIdentity,
  locale: Locale,
  outputDir = PROCESSED_DOCS_PATH,
): string {
  return join(outputDir, getDocKey({ ...doc, locale }) + ".json");
}
