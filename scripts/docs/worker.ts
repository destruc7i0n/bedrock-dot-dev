import { getProcessedDocPath } from "@lib/docs/paths";
import { processDoc } from "@lib/docs/process";
import { readDocSource } from "@lib/docs/read";

import type { DocJob } from "./cache";
import {
  getDocDigest,
  restoreFromCache,
  saveToCache,
  writeFileAtomic,
} from "./cache";

export interface WorkerRequest {
  job: DocJob;
  sourceDir: string;
  outputDir: string;
  cacheDir: string;
  processingDigest: string;
  checkCache: boolean;
}

export interface WorkerResult {
  digest: string;
  cached: boolean;
}

export default async function processFile({
  job,
  sourceDir,
  outputDir,
  cacheDir,
  processingDigest,
  checkCache,
}: WorkerRequest): Promise<WorkerResult> {
  const { locale, ...doc } = job;
  const source = await readDocSource(doc, sourceDir);
  const digest = getDocDigest(processingDigest, job, source);
  const output = getProcessedDocPath(doc, locale, outputDir);
  if (checkCache && (await restoreFromCache(cacheDir, digest, output))) {
    return { digest, cached: true };
  }
  const contents = JSON.stringify(processDoc(source, doc));
  await Promise.all([
    writeFileAtomic(output, contents),
    saveToCache(cacheDir, digest, contents),
  ]);
  return { digest, cached: false };
}
