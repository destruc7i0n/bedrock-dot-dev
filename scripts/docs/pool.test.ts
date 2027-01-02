import {
  appendFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "fs/promises";
import { rejects } from "node:assert/strict";
import { tmpdir } from "os";
import { dirname, join } from "path";

import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";

import { getHtml } from "@lib/docs/modules/render";
import { getDocKey, getMetadataPaths, getModulePath } from "@lib/docs/paths";
import { processDoc } from "@lib/docs/process";
import { readProcessedDoc } from "@lib/docs/read";
import { Locale } from "@lib/i18n";

import type { DocJob } from "./cache";
import { getProcessingDigest } from "./cache";
import { processDocs, resolveWorkerCount } from "./pool";

const locale = Locale.English;
const job = (minor: string, file: string): DocJob => ({
  locale,
  major: "1.20.0.0",
  minor,
  file,
});
const jobs = [
  job("1.20.0.1", "Entities"),
  job("1.20.0.1", "Texture Sets"),
  job("1.20.0.2", "Entities"),
];
const html = (name: string) =>
  `<h1>${name} Documentation Version: 1.20.0.1</h1>
<h2><p id="Index">Index</p></h2>
<table><tr><td><a href="#A">A</a></td></tr></table>
<a href="#Index">Back to top</a>
<h2><p id="A">A</p></h2>
<textarea readonly="true" cols="1" rows="1">\n{ "a": 1 }\n</textarea>
<a href="#Index">Back to top</a><br><br>`;

let root: string;
let sourceDir: string;
let outputDir: string;
let cacheDir: string;

const sourcePath = ({ major, minor, file }: DocJob) =>
  join(sourceDir, major, minor, `${file}.html`);
const outputPath = (doc: DocJob) => join(outputDir, `${getDocKey(doc)}.json`);
const run = (docs = jobs, processingDigest = "a", workers = 2) =>
  processDocs(docs, {
    sourceDir,
    outputDir,
    cacheDir,
    workers,
    processingDigest,
  });
const readDigests = async () =>
  JSON.parse(await readFile(join(outputDir, "digests.json"), "utf-8"));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "docs-processing-"));
  sourceDir = join(root, "source");
  outputDir = join(root, "output");
  cacheDir = join(root, "cache");
  for (const doc of jobs) {
    await mkdir(dirname(sourcePath(doc)), { recursive: true });
    await writeFile(sourcePath(doc), html(getDocKey(doc)));
  }
});

afterEach(() => rm(root, { recursive: true, force: true }));

test("writes the processor output and a digest per doc", async () => {
  const result = await run();
  expect(result).toMatchObject({ cached: 0, processed: 3 });
  expect(await readDigests()).toEqual(result.digests);
  expect(Object.keys(result.digests)).toEqual(jobs.map(getDocKey));
  expect(new Set(Object.values(result.digests)).size).toBe(3);
  for (const { locale, ...doc } of jobs) {
    const source = html(getDocKey({ locale, ...doc }));
    expect(await readProcessedDoc(doc, locale, outputDir)).toEqual(
      processDoc(source, doc),
    );
  }
});

test("reuses results, and only processes changed sources", async () => {
  const first = await run();
  expect(await run()).toEqual({ ...first, cached: 3, processed: 0 });

  await appendFile(sourcePath(jobs[0]), "<p>changed</p>");
  const changed = await run();
  expect(changed).toMatchObject({ cached: 2, processed: 1 });
  const [key, ...unchanged] = jobs.map(getDocKey);
  expect(changed.digests[key]).not.toBe(first.digests[key]);
  for (const other of unchanged) {
    expect(changed.digests[other]).toBe(first.digests[other]);
  }
  expect(await readFile(outputPath(jobs[0]), "utf-8")).toContain("changed");
});

test("a processor change invalidates everything", async () => {
  const first = await run();
  const second = await run(jobs, "b");
  expect(second).toMatchObject({ cached: 0, processed: 3 });
  for (const key of jobs.map(getDocKey)) {
    expect(second.digests[key]).not.toBe(first.digests[key]);
  }
  expect(await readdir(cacheDir)).toHaveLength(3);
});

test("repairs missing and corrupt outputs from the cache", async () => {
  await run();
  const before = await Promise.all(jobs.map((d) => readFile(outputPath(d))));
  await rm(outputPath(jobs[0]));
  await writeFile(outputPath(jobs[1]), "{");
  await rm(outputPath(jobs[2]));
  await mkdir(join(outputPath(jobs[2]), "nested"), { recursive: true });

  expect(await run()).toMatchObject({ cached: 3, processed: 0 });
  expect(await Promise.all(jobs.map((d) => readFile(outputPath(d))))).toEqual(
    before,
  );
});

test("reprocesses when cache entries are corrupt", async () => {
  const { digests } = await run();
  const before = await readFile(outputPath(jobs[0]), "utf-8");
  for (const name of await readdir(cacheDir)) {
    const path = join(cacheDir, name);
    await writeFile(path, (await readFile(path)).subarray(0, 80));
  }
  await rm(outputDir, { recursive: true });
  expect(await run()).toMatchObject({ digests, cached: 0, processed: 3 });
  expect(await readFile(outputPath(jobs[0]), "utf-8")).toBe(before);
  expect(await run()).toMatchObject({ cached: 3 });
});

test("removes stale outputs and cache entries", async () => {
  await run();
  await writeFile(`${outputPath(jobs[0])}.leftover.tmp`, "");
  const { digests } = await run([jobs[0]]);
  expect(Object.keys(digests)).toEqual([getDocKey(jobs[0])]);
  expect(await Bun.file(outputPath(jobs[0])).exists()).toBe(true);
  for (const stale of jobs.slice(1)) {
    expect(await Bun.file(outputPath(stale)).exists()).toBe(false);
  }
  expect(await Bun.file(outputPath(jobs[0]) + ".leftover.tmp").exists()).toBe(
    false,
  );
  expect(await readdir(cacheDir)).toHaveLength(1);
});

test("an unwritable cache does not fail the run", async () => {
  await writeFile(cacheDir, "not a directory");
  expect(await run()).toMatchObject({ cached: 0, processed: 3 });
  expect(await Bun.file(outputPath(jobs[0])).exists()).toBe(true);
});

test("a failed worker identifies the missing source and invalidates the previous manifest", async () => {
  await run();
  const missing = jobs[0];
  await rm(sourcePath(missing));
  await rejects(run(), { message: "Could not process " + getDocKey(missing) });
  expect(await Bun.file(join(outputDir, "digests.json")).exists()).toBe(false);
});

test("worker count", () => {
  expect(resolveWorkerCount()).toBeGreaterThan(0);
  expect(resolveWorkerCount("8")).toBe(8);
  for (const value of ["0", "-1", "1.5", "many"]) {
    expect(() => resolveWorkerCount(value)).toThrow("positive integer");
  }
});

test("the processor digest covers imported code and the lockfile", async () => {
  const dir = join(root, "src/lib/docs");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "process.ts"), 'export { parse } from "./parser"');
  const parser = join(dir, "parser.ts");
  const lock = join(root, "bun.lock");
  await writeFile(parser, "export const parse = () => 1");
  await writeFile(lock, "v1");
  const initial = await getProcessingDigest(root);
  await writeFile(join(dir, "unused.ts"), "export const unrelated = 0");
  expect(await getProcessingDigest(root)).toBe(initial);
  await writeFile(parser, "export const parse = () => 2");
  const changed = await getProcessingDigest(root);
  expect(changed).not.toBe(initial);
  await writeFile(lock, "v2");
  expect(await getProcessingDigest(root)).not.toBe(changed);
});

test("preserves unrelated files and directories in a shared cache", async () => {
  await mkdir(join(cacheDir, "shared"), { recursive: true });
  const note = join(cacheDir, "shared", "note");
  await writeFile(note, "keep");
  await writeFile(join(cacheDir, "unrelated.json.zst"), "keep");
  await run();
  expect(await readFile(note, "utf8")).toBe("keep");
  expect(await readFile(join(cacheDir, "unrelated.json.zst"), "utf8")).toBe(
    "keep",
  );
});

test("rejects a zero-sized worker pool before publishing results", async () => {
  await rejects(run(jobs, "a", 0), {
    message: "Worker count must be a positive integer",
  });
  expect(await Bun.file(join(outputDir, "digests.json")).exists()).toBe(false);
});

test("repairs a non-directory output root", async () => {
  await writeFile(outputDir, "bad");
  expect((await run()).processed).toBe(jobs.length);
});

test("refuses to prune a symlinked output directory", async () => {
  const target = join(root, "unrelated");
  await mkdir(target);
  const sentinel = join(target, "digests.json");
  await writeFile(sentinel, "keep");
  await symlink(target, outputDir, "junction");
  await rejects(run(), {
    message: `Refusing to prune a symlinked output directory: ${outputDir}`,
  });
  expect(await readFile(sentinel, "utf8")).toBe("keep");
});

test("tagging a version adds its Markdown and removing the tag drops it", async () => {
  const archive = jobs[0];
  const tagged = { ...archive, withMarkdown: true };
  const key = getDocKey(archive);
  const getMarkdown = async () =>
    (await readProcessedDoc(archive, locale, outputDir)).markdown;
  const first = await run([archive]);
  expect(await getMarkdown()).toBeUndefined();
  const next = await run([tagged]);
  expect(next.digests[key]).not.toBe(first.digests[key]);
  expect(await getMarkdown()).toBe(
    processDoc(html(key), archive, "markdown").html,
  );
  expect(await run([tagged])).toMatchObject({
    ...next,
    cached: 1,
    processed: 0,
  });
  expect((await run([archive])).digests).toEqual(first.digests);
  expect(await getMarkdown()).toBeUndefined();
});

const modulePath = (doc: DocJob) => join(sourceDir, getModulePath(doc));
async function saveModule(
  doc: DocJob,
  description: string,
  code = '{ "a": 1 }',
) {
  const nodes = [
    { name: "A", description: [description], examples: [{ text: [code] }] },
  ];
  await mkdir(dirname(modulePath(doc)), { recursive: true });
  await writeFile(modulePath(doc), JSON.stringify({ name: doc.file, nodes }));
}

test("adding, changing and removing a module only affects its page", async () => {
  const before = await run();
  const doc = jobs[1];
  const read = () => readProcessedDoc(doc, locale, outputDir);
  await saveModule(doc, "New");
  expect(await run()).toMatchObject({ cached: 2, processed: 1, modules: 1 });
  expect(await read()).toMatchObject({
    module: { page: { name: doc.file } },
  });
  expect(await run()).toMatchObject({ cached: 3, modules: 1 });
  await saveModule(doc, "Updated");
  expect(await run()).toMatchObject({ cached: 2, processed: 1 });
  expect(getHtml(await read())).toContain("Updated");

  await rm(modulePath(doc));
  expect((await run()).digests).toEqual(before.digests);
  expect((await read()).module).toBeUndefined();
});

test("both formats fall back to HTML and report why, also from the cache", async () => {
  const doc = { ...jobs[1], withMarkdown: true };
  const key = getDocKey(doc);
  using warn = spyOn(console, "warn").mockImplementation(() => {});
  async function expectFallback(reason: string) {
    for (const cached of [0, 1]) {
      expect(await run([doc])).toMatchObject({ cached, modules: 0 });
      expect(warn).toHaveBeenLastCalledWith(
        expect.stringMatching(`^Falling back for ${key}: ${reason}`),
      );
      const page = await readProcessedDoc(doc, locale, outputDir);
      expect(page.html).toBe(processDoc(html(key), doc).html);
      expect(page.markdown).toBe(processDoc(html(key), doc, "markdown").html);
    }
  }
  await saveModule(doc, "New", "incorrect");
  await expectFallback("unmatched content");
  await rm(modulePath(doc));
  await mkdir(modulePath(doc));
  await expectFallback("unreadable module");
});

test("block data only affects a page with a module", async () => {
  const doc = job("1.20.0.1", "Addons");
  await writeFile(sourcePath(doc), html("Addons"));
  const path = join(sourceDir, getMetadataPaths(doc)[0][1]);
  await mkdir(dirname(path), { recursive: true });
  const plain = await run([doc]);
  await writeFile(path, "{}");
  expect((await run([doc])).digests).toEqual(plain.digests);

  await saveModule(doc, "New");
  const first = await run([doc]);
  expect(first).toMatchObject({ processed: 1, modules: 1 });
  await writeFile(path, "[]");
  const second = await run([doc]);
  expect(second).toMatchObject({ processed: 1, modules: 1 });
  expect(second.digests).not.toEqual(first.digests);
  await rm(path);
  await mkdir(path);
  expect(await run([doc])).toMatchObject({ processed: 1, modules: 1 });
});
