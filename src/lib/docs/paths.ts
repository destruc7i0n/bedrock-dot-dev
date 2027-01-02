import { join } from "path";

import type { Locale } from "../i18n";
import { PROCESSED_DOCS_PATH } from "./constants";
import type { DocIdentity, MetadataFile } from "./types";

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

export const componentPages = ["Item", "Blocks", "Entities"] as const;
export type ComponentPage = (typeof componentPages)[number];
export const isComponentPage = (file: string): file is ComponentPage =>
  componentPages.some((page) => page === file);

export function getMetadataPaths({
  major,
  minor,
  file,
}: DocIdentity): [MetadataFile, string][] {
  const folder = join(major, minor, "metadata");
  if (file === "Addons")
    return [["blocks", join(folder, "vanilladata_modules/mojang-blocks.json")]];
  if (!isComponentPage(file)) return [];
  const name = `${file.toLowerCase()}.json`;
  return [
    ["schemas", join(folder, "component_schemas", name)],
    ["vanilla", join(folder, "vanilla_components", name)],
    ["source", join(folder, "source.json")],
  ];
}

export function getProcessedDocPath(
  doc: DocIdentity,
  locale: Locale,
  outputDir = PROCESSED_DOCS_PATH,
): string {
  return join(outputDir, getDocKey({ ...doc, locale }) + ".json");
}
