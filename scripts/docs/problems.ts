import { getMetadataPath } from "@lib/docs/paths";
import { readDocInput, readProcessedDoc } from "@lib/docs/read";
import { Locale } from "@lib/i18n";

// The site falls back or leaves details out instead of failing to build, so this
// is what reports it.
export async function findProblems(
  major: string,
  minor: string,
  files: string[],
) {
  const problems: string[] = [];
  for (const file of files) {
    const doc = { major, minor, file };
    const { fallbackReason } = await readProcessedDoc(doc, Locale.English);
    const { module, metadata } = await readDocInput(doc);
    if (fallbackReason) problems.push(`${minor}/${file}: ${fallbackReason}`);
    if (!module) problems.push(`${minor}/${file}: missing module`);
    const path = getMetadataPath(doc);
    if (path && !metadata) problems.push(`${minor}/${file}: missing ${path}`);
  }
  return problems;
}
