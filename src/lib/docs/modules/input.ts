import { z } from "astro/zod";

import type { DocIdentity } from "../types";

const text = z.string().refine((value) => value.isWellFormed());
const lines = z.array(text);
const docExample = z.strictObject({ name: text.optional(), text: lines });

// Strict, because a new key may hold content that nothing shows yet.
const docNode = z.strictObject({
  name: text.optional(),
  description: lines.optional(),
  description_title: text.optional(),
  type: text.optional(),
  default: text.optional(),
  get nodes() {
    return z.array(docNode).optional();
  },
  nodes_title: text.optional(),
  nodes_as_table: z.boolean().optional(),
  table_name_title: text.optional(),
  table_type_title: text.optional(),
  table_default_title: text.optional(),
  table_description_title: text.optional(),
  examples: z.array(docExample).optional(),
  examples_title: text.optional(),
  examples_print_mode: z.literal("code").optional(),
  header_level: z.int().optional(),
  show_in_index: z.boolean().optional(),
});

const docModule = z.strictObject({
  name: text,
  version: text.optional(),
  nodes: z.array(docNode).min(1),
});

export type DocExample = z.infer<typeof docExample>;
export type DocNode = z.infer<typeof docNode>;

export class ModuleError extends Error {}

export const where = (path: string[]) =>
  path.length ? " in " + path.join(" > ") : "";

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseJson(source: string, name: string): unknown {
  try {
    return JSON.parse(source.startsWith("\uFEFF") ? source.slice(1) : source);
  } catch {
    throw new ModuleError(`invalid JSON in the ${name}`);
  }
}

export function readModule(raw: string, doc: DocIdentity): DocNode[] {
  const { data, error } = docModule.safeParse(parseJson(raw, "module"));
  if (error) {
    const [{ message, path }] = error.issues;
    throw new ModuleError(
      `${message} at ${z.core.toDotPath(["module", ...path])}`,
    );
  }
  // The stamp is not always right: every module in 1.21.90.20 says 1.21.90.0.
  // The archived page of the same release has to match the content instead.
  if (data.name !== doc.file) throw new ModuleError("module identity mismatch");
  return data.nodes;
}
