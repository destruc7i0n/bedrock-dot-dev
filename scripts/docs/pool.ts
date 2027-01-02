import { lstat, readdir, rm, rmdir } from "fs/promises";
import { availableParallelism } from "os";
import { join } from "path";

import { Tinypool } from "tinypool";

import { DOCS_SUBMODULE_PATH, PROCESSED_DOCS_PATH } from "@lib/docs/constants";
import { getDocKey, getProcessedDocPath } from "@lib/docs/paths";

import type { DocDigests, DocJob } from "./cache";
import {
  DOCS_CACHE_PATH,
  DOCS_DIGESTS_FILE,
  getProcessingDigest,
  hasCachedDocs,
  pruneCache,
  writeFileAtomic,
} from "./cache";
import type { WorkerRequest, WorkerResult } from "./worker";

const DEFAULT_MAX_WORKERS = 4;

interface ProcessDocsOptions {
  sourceDir?: string;
  outputDir?: string;
  cacheDir?: string;
  workers?: number;
  processingDigest?: string;
}

interface ProcessDocsResult {
  digests: DocDigests;
  cached: number;
  processed: number;
  modules: number;
}

export function resolveWorkerCount(value?: string): number {
  if (!value) return Math.min(DEFAULT_MAX_WORKERS, availableParallelism());
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error(`Worker count must be a positive integer, got "${value}"`);
  }
  return count;
}

const pruneOutputs = async (dir: string, expected: Set<string>) => {
  const entries = await readdir(dir, { withFileTypes: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  let kept = 0;
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !expected.has(path)) {
      if (await pruneOutputs(path, expected)) kept++;
      else await rmdir(path);
    } else if (entry.isFile() && expected.has(path)) {
      kept++;
    } else {
      await rm(path, { recursive: true, force: true });
    }
  }
  return kept;
};

function reportFallbacks(jobs: DocJob[], results: WorkerResult[]) {
  const pages = Map.groupBy(
    jobs.map((job, i) => ({ job, reason: results[i].fallbackReason })),
    ({ reason }) => reason,
  );
  for (const [reason, group] of pages) {
    if (reason === undefined) continue;
    const names = group.slice(0, 5).map(({ job }) => getDocKey(job));
    const more = group.length > 5 ? ` and ${group.length - 5} more` : "";
    console.warn(`Falling back for ${names.join(", ")}${more}: ${reason}`);
  }
}

export async function processDocs(
  jobs: DocJob[],
  {
    sourceDir = DOCS_SUBMODULE_PATH,
    outputDir = PROCESSED_DOCS_PATH,
    cacheDir = DOCS_CACHE_PATH,
    workers: maxWorkers = resolveWorkerCount(),
    processingDigest: providedDigest,
  }: ProcessDocsOptions = {},
): Promise<ProcessDocsResult> {
  if (!Number.isSafeInteger(maxWorkers) || maxWorkers < 1) {
    throw new Error("Worker count must be a positive integer");
  }

  const output = await lstat(outputDir).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    },
  );
  if (output?.isSymbolicLink()) {
    throw new Error(
      `Refusing to prune a symlinked output directory: ${outputDir}`,
    );
  }
  if (output?.isFile()) await rm(outputDir);
  const digestsPath = join(outputDir, DOCS_DIGESTS_FILE);
  await rm(digestsPath, { recursive: true, force: true });

  await pruneOutputs(
    join(outputDir),
    new Set(
      jobs.map(({ locale, ...doc }) =>
        getProcessedDocPath(doc, locale, outputDir),
      ),
    ),
  );

  const processingDigest = providedDigest ?? (await getProcessingDigest());
  const checkCache = await hasCachedDocs(cacheDir);
  const options = {
    sourceDir,
    outputDir,
    cacheDir,
    processingDigest,
    checkCache,
  };
  const threads = Math.min(maxWorkers, jobs.length);
  const pool = new Tinypool({
    filename: join(import.meta.dir, "worker.ts"),
    minThreads: threads,
    maxThreads: Math.max(1, threads),
  });

  async function run(job: DocJob): Promise<WorkerResult> {
    try {
      return await pool.run({ ...options, job } satisfies WorkerRequest);
    } catch (cause) {
      throw new Error(`Could not process ${getDocKey(job)}`, { cause });
    }
  }

  try {
    const results = await Promise.all(jobs.map(run));
    const digests: DocDigests = Object.fromEntries(
      jobs.map((job, i) => [getDocKey(job), results[i].digest]),
    );
    if (Object.keys(digests).length !== jobs.length)
      throw new Error("Duplicate documentation jobs");
    await writeFileAtomic(digestsPath, JSON.stringify(digests));
    await pruneCache(cacheDir, Object.values(digests));
    reportFallbacks(jobs, results);
    const cached = results.filter((result) => result.cached).length;
    const modules = results.filter(({ module }) => module).length;
    return { digests, cached, processed: jobs.length - cached, modules };
  } finally {
    await pool.destroy();
  }
}
