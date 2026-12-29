import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { DOCS_MANIFEST_PATH } from "@lib/docs/constants";

import { createDocsManifest } from "./scan";

const manifest = createDocsManifest();
await mkdir(dirname(DOCS_MANIFEST_PATH), { recursive: true });
await writeFile(DOCS_MANIFEST_PATH, JSON.stringify(manifest));
