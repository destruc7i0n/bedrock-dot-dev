import { mkdir, readdir, readFile, rename, rm, writeFile } from "fs/promises";
import { dirname, join, resolve } from "path";

import type { DocIdentity } from "@lib/docs/types";
import type { Locale } from "@lib/i18n";

// Bump when the cache entry format or output serialization changes.
const CACHE_VERSION = 1;
const ENTRY_EXTENSION = ".json.zst";
// Entries are the sha256 of the uncompressed output, then the zstd payload.
const CHECKSUM_LENGTH = 64;
const cacheEntry = new Bun.Glob(
  "[0-9a-f]".repeat(CHECKSUM_LENGTH) + ENTRY_EXTENSION,
);

const PROJECT_ROOT = resolve(import.meta.dir, "../..");

export const DOCS_CACHE_PATH = "node_modules/.cache/bedrock-docs";
export const DOCS_DIGESTS_FILE = "digests.json";

export type DocDigests = Record<string, string>;

export interface DocJob extends DocIdentity {
  locale: Locale;
}

export const getDocKey = ({ locale, major, minor, file }: DocJob) =>
  `${locale}/${major}/${minor}/${file}`;

const sha256 = (...parts: (string | Uint8Array)[]) => {
  const hasher = new Bun.CryptoHasher("sha256");
  for (const part of parts) hasher.update(part);
  return hasher.digest("hex");
};

export async function getProcessingDigest(
  root = PROJECT_ROOT,
): Promise<string> {
  const [bundle, lockfile] = await Promise.all([
    Bun.build({
      entrypoints: [join(root, "src/lib/docs/process.ts")],
      root,
      target: "bun",
      packages: "external",
      env: "disable",
      minify: { whitespace: true },
    }),
    readFile(join(root, "bun.lock")),
  ]);
  const outputs = await Promise.all(
    bundle.outputs.map(async (output) => sha256(await output.text())),
  );
  return sha256(
    JSON.stringify([CACHE_VERSION, Bun.version, sha256(lockfile), outputs]),
  );
}

export const getDocDigest = (
  processingDigest: string,
  job: DocJob,
  source: string,
) => sha256(JSON.stringify([processingDigest, getDocKey(job)]), source);

export async function writeFileAtomic(
  filePath: string,
  contents: string | Uint8Array,
) {
  await mkdir(dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents);
    await rename(temporary, filePath);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function hasCachedDocs(cacheDir: string) {
  const files = await readdir(cacheDir).catch(() => []);
  return files.some((name) => cacheEntry.match(name));
}

const getEntryPath = (cacheDir: string, digest: string) =>
  join(cacheDir, `${digest}${ENTRY_EXTENSION}`);

export async function restoreFromCache(
  cacheDir: string,
  digest: string,
  outputPath: string,
): Promise<boolean> {
  const entry = await readFile(getEntryPath(cacheDir, digest)).catch(
    () => undefined,
  );
  if (!entry) return false;

  const checksum = entry.toString("latin1", 0, CHECKSUM_LENGTH);
  const current = await readFile(outputPath).catch(() => undefined);
  if (current && sha256(current) === checksum) return true;

  let contents: Uint8Array;
  try {
    contents = Bun.zstdDecompressSync(entry.subarray(CHECKSUM_LENGTH));
  } catch {
    return false;
  }
  if (sha256(contents) !== checksum) return false;

  await writeFileAtomic(outputPath, contents);
  return true;
}

export async function saveToCache(
  cacheDir: string,
  digest: string,
  contents: string,
) {
  try {
    await writeFileAtomic(
      getEntryPath(cacheDir, digest),
      Buffer.concat([
        Buffer.from(sha256(contents), "latin1"),
        Bun.zstdCompressSync(contents, { level: 1 }),
      ]),
    );
  } catch (error) {
    console.warn("Could not write docs cache entry:", error);
  }
}

/** Only prune our own cache entries. The configured directory can be shared. */
export async function pruneCache(cacheDir: string, digests: Iterable<string>) {
  const used = new Set(
    Array.from(digests, (digest) => `${digest}${ENTRY_EXTENSION}`),
  );
  const names = await readdir(cacheDir).catch(() => []);
  await Promise.all(
    names
      .filter((name) => cacheEntry.match(name) && !used.has(name))
      .map((name) =>
        rm(join(cacheDir, name), { force: true }).catch((error) =>
          console.warn("Could not prune docs cache:", error),
        ),
      ),
  );
}
