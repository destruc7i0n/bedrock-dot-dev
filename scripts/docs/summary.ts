import { readProcessedDoc } from "@lib/docs/read";
import { Locale } from "@lib/i18n";
import { getTags } from "@lib/tags";
import { bedrockVersionsInOrder } from "@lib/versions/helpers";

import { findProblems } from "./problems";
import { createDocsManifest } from "./scan";

const { versions } = createDocsManifest();
const tags = Object.values(await getTags(Locale.English));
const current = new Set(tags.map(([, minor]) => minor));
const problems: string[] = [];
let newPages = 0;
let oldPages = 0;

console.log("| Version | New renderer | Old renderer |\n| --- | --- | --- |");
for (const [major, minor, files] of bedrockVersionsInOrder(
  versions[Locale.English]!,
)) {
  let count = 0;
  for (const file of files) {
    const doc = { major, minor, file };
    const page = await readProcessedDoc(doc, Locale.English);
    if (page.article) count++;
    if (page.fallbackReason && !current.has(minor))
      problems.push(`${minor}/${file}: ${page.fallbackReason}`);
  }
  newPages += count;
  oldPages += files.length - count;
  console.log(`| ${minor} | ${count} | ${files.length - count} |`);
  if (current.has(minor))
    problems.push(...(await findProblems(major, minor, files)));
}
console.log(`| All | ${newPages} | ${oldPages} |\n\nProblems:\n`);
for (const problem of problems) console.log(`- ${problem}`);
