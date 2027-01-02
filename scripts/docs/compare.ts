import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { PROCESSED_DOCS_PATH } from "@lib/docs/constants";
import { sidebarLinks } from "@lib/docs/modules/output";
import { getHtml } from "@lib/docs/modules/render";
import { getDocKey } from "@lib/docs/paths";
import type { ProcessedDoc } from "@lib/docs/types";
import { Locale } from "@lib/i18n";
import { listDocs } from "@lib/versions/list";

import { inspect, keepsAll, words } from "./loss";

const baseline = process.argv[2];
if (!baseline) throw new Error("Pass the previous processed docs directory");

function ids(doc: ProcessedDoc) {
  return new Set(sidebarLinks(Object.values(doc.sidebar)).map(({ id }) => id));
}

function duplicates(doc: ProcessedDoc) {
  let count = 0;
  for (const { elements } of Object.values(doc.sidebar)) {
    count += elements.length - new Set(elements.map((e) => e.id)).size;
  }
  return count;
}

const totals = {
  files: 0,
  anchors: 0,
  samples: 0,
  duplicatesBefore: 0,
  duplicatesAfter: 0,
  missingTargetsBefore: 0,
  missingTargetsAfter: 0,
};
const tagged = new Set(
  (await listDocs(Locale.English))
    .filter(({ tags }) => tags.length)
    .map((page) => `${getDocKey(page)}.json`),
);
const losses = [
  ["text", "lostText"],
  ["anchors", "lostAnchors"],
  ["links", "lostLinks"],
  ["samples", "lostSamples"],
] as const;
const differences: Record<string, string[]> = {};
const paths = (cwd: string) =>
  [...new Bun.Glob("*/*/*/*.json").scanSync({ cwd })].sort();
const files = paths(baseline);
if (!files.length) throw new Error("The previous docs directory is empty");
const current = new Set(paths(PROCESSED_DOCS_PATH));
const missing = files.filter((path) => !current.has(path));
if (missing.length) throw new Error(`Missing pages: ${missing.join(", ")}`);
for (const path of files) {
  const read = (dir: string): ProcessedDoc =>
    JSON.parse(readFileSync(join(dir, path), "utf8"));
  const before = read(baseline);
  const after = read(PROCESSED_DOCS_PATH);
  const old = inspect(getHtml(before));
  const next = inspect(getHtml(after));
  totals.files++;
  totals.anchors += old.anchors.length;
  totals.samples += old.samples.length;
  totals.duplicatesBefore += duplicates(before);
  totals.duplicatesAfter += duplicates(after);
  const record = (key: string) => (differences[key] ??= []).push(path);
  for (const [key, lost] of losses) {
    if (!keepsAll(old[key], next[key])) record(lost);
    else if (next[key].length > old[key].length) record(`${key}Added`);
  }
  if (
    before.markdown &&
    (after.markdown || tagged.has(path)) &&
    !keepsAll(words(before.markdown), words(after.markdown ?? ""))
  )
    record("lostMarkdown");
  for (const key of ["title", "headings", "sidebar"] as const) {
    if (!isDeepStrictEqual(before[key], after[key])) record(key);
  }
  const oldIds = ids(before),
    newIds = ids(after);
  if ([...oldIds, ...old.targets].some((id) => !next.targets.has(id)))
    record("lostIds");
  if ([...newIds].some((id) => !oldIds.has(id))) record("addedIds");
  for (const id of oldIds)
    if (!old.targets.has(id)) totals.missingTargetsBefore++;
  for (const id of newIds) {
    if (!next.targets.has(id)) {
      totals.missingTargetsAfter++;
      (differences.missingTargets ??= []).push(path + "#" + id);
    }
  }
  if (next.textareas) record("textareas");
}
console.log(JSON.stringify({ totals, differences }, null, 2));
if (
  totals.duplicatesAfter ||
  totals.missingTargetsAfter ||
  Object.keys(differences).some(
    (key) => key.startsWith("lost") || key === "textareas",
  )
)
  process.exitCode = 1;
