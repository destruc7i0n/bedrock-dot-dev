import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { Parser } from "htmlparser2";

import { PROCESSED_DOCS_PATH } from "@lib/docs/constants";
import type { ProcessedDoc } from "@lib/docs/types";

const baseline = process.argv[2];
if (!baseline) throw new Error("Pass the previous processed docs directory");

function inspect(html: string) {
  const anchors: string[] = [];
  const targets = new Set<string>();
  const samples: string[] = [];
  let code: string | undefined;
  let text = "";
  let textareas = 0;
  new Parser({
    onopentag(name, attrs) {
      if (attrs.id) targets.add(attrs.id);
      if (
        attrs.id &&
        ((name === "a" && attrs.class === "anchor") ||
          ["h1", "h2", "h3", "h4", "h5", "h6"].includes(name))
      ) {
        anchors.push(attrs.id);
      }
      if (name === "pre") code = "";
      if (name === "textarea") textareas++;
    },
    ontext(value) {
      if (code !== undefined) code += value;
      else text += value;
    },
    onclosetag(name) {
      if (name === "pre" && code !== undefined) {
        samples.push(code);
        code = undefined;
      }
    },
  }).end(html);
  return { text, anchors, samples, textareas, targets };
}

function ids(doc: ProcessedDoc) {
  return new Set(
    Object.values(doc.sidebar).flatMap(({ header, elements }) => [
      header.id,
      ...elements.map((e) => e.id),
    ]),
  );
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
const differences: Record<string, string[]> = {};
const paths = (cwd: string) =>
  [...new Bun.Glob("*/*/*/*.json").scanSync({ cwd })].sort();
const files = paths(baseline);
if (!files.length || !isDeepStrictEqual(files, paths(PROCESSED_DOCS_PATH)))
  throw new Error("Expected matching non-empty archive paths");
for (const path of files) {
  const read = (dir: string): ProcessedDoc =>
    JSON.parse(readFileSync(join(dir, path), "utf8"));
  const before = read(baseline);
  const after = read(PROCESSED_DOCS_PATH);
  const old = inspect(before.html);
  const next = inspect(after.html);
  totals.files++;
  totals.anchors += old.anchors.length;
  totals.samples += old.samples.length;
  totals.duplicatesBefore += duplicates(before);
  totals.duplicatesAfter += duplicates(after);
  const record = (key: string) => (differences[key] ??= []).push(path);
  for (const key of ["text", "anchors", "samples"] as const) {
    if (!isDeepStrictEqual(old[key], next[key])) record(key);
  }
  for (const key of ["title", "headings", "sidebar"] as const) {
    if (!isDeepStrictEqual(before[key], after[key])) record(key);
  }
  const oldIds = ids(before),
    newIds = ids(after);
  if ([...oldIds].some((id) => !newIds.has(id))) record("lostIds");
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
  ["text", "lostIds", "anchors", "samples", "textareas"].some(
    (k) => differences[k],
  )
)
  process.exitCode = 1;
