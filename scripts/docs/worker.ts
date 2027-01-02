import { getProcessedDocPath } from "@lib/docs/paths";
import { prepareDoc } from "@lib/docs/process";
import { readDocInput } from "@lib/docs/read";
import type { ProcessedDoc } from "@lib/docs/types";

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
  module: boolean;
  fallbackReason?: string;
}

const summarize = ({ article, fallbackReason }: Partial<ProcessedDoc>) => ({
  module: article !== undefined,
  fallbackReason,
});

export default async function processFile({
  job,
  sourceDir,
  outputDir,
  cacheDir,
  processingDigest,
  checkCache,
}: WorkerRequest): Promise<WorkerResult> {
  const { locale, withMarkdown = false, ...doc } = job;
  const source = await readDocInput(doc, sourceDir);
  const digest = getDocDigest(processingDigest, job, source);
  const output = getProcessedDocPath(doc, locale, outputDir);
  const saved = checkCache
    ? await restoreFromCache(cacheDir, digest, output)
    : undefined;
  if (saved) {
    const page: Partial<ProcessedDoc> =
      source.module === undefined
        ? source
        : JSON.parse(new TextDecoder().decode(saved));
    return { digest, cached: true, ...summarize(page) };
  }
  const page = prepareDoc(source, doc, withMarkdown);
  // Types can refer to each other, but a link only needs the target.
  const contents = JSON.stringify(page, (key, value) =>
    key === "typeTarget" && value ? { id: value.id } : value,
  );
  await Promise.all([
    writeFileAtomic(output, contents),
    saveToCache(cacheDir, digest, contents),
  ]);
  return { digest, cached: false, ...summarize(page) };
}
