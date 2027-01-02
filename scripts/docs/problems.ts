import { componentPages, getMetadataPaths } from "@lib/docs/paths";
import { readDocInput, readProcessedDoc } from "@lib/docs/read";
import { Locale } from "@lib/i18n";

// The site falls back or leaves details out instead of failing to build, so this
// is what reports it.
export async function findProblems(
  major: string,
  minor: string,
  files: string[],
) {
  const problems = componentPages
    .filter((file) => !files.includes(file))
    .map((file) => `${minor}/${file}: missing page`);
  for (const file of files) {
    const doc = { major, minor, file };
    const { fallbackReason } = await readProcessedDoc(doc, Locale.English);
    const { module, metadata = {} } = await readDocInput(doc);
    if (fallbackReason) problems.push(`${minor}/${file}: ${fallbackReason}`);
    if (!module) problems.push(`${minor}/${file}: missing module`);
    for (const [name, path] of getMetadataPaths(doc))
      if (!metadata[name]) problems.push(`${minor}/${file}: missing ${path}`);
  }
  return problems;
}
