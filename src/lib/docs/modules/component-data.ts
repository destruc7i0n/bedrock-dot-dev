import { isDeepStrictEqual } from "node:util";

import { orList } from "../text";
import type { DocInput } from "../types";
import { ModuleError, parseJson } from "./input";

export interface Schema {
  type?: string;
  title?: string;
  // What an array or object holds.
  of?: string;
  // The limits of each value it holds, unless they have a name.
  each?: Schema;
  description?: string;
  deprecated?: boolean;
  default?: unknown;
  properties?: Record<string, Schema>;
  required?: string[];
  oneOf?: Schema[];
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  multipleOf?: number;
  pattern?: string;
}

interface VanillaComponent {
  used_by?: string[];
  example?: { identifier: string; value: unknown };
}

type Source = Pick<ComponentData, "commit" | "entities">;

export interface ComponentData {
  schemas: Record<string, Schema>;
  types?: Record<string, Schema>;
  vanilla?: Record<string, VanillaComponent>;
  registered?: string[];
  commit?: string;
  // The file of each vanilla entity.
  entities?: Record<string, string>;
}

type Nested = "of" | "each" | "properties" | "oneOf";
export interface JsonSchema extends Omit<Schema, Nested> {
  $ref?: string;
  items?: JsonSchema;
  additionalProperties?: JsonSchema | boolean;
  properties?: Record<string, JsonSchema>;
  oneOf?: JsonSchema[];
  definitions?: Record<string, JsonSchema>;
}

export const shownKeywords = [
  "type",
  "title",
  "description",
  "deprecated",
  "default",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "enum",
  "pattern",
  "multipleOf",
] as const;

const hasDetails = (schema: Schema) =>
  Object.keys(schema).some((key) => !["type", "of", "title"].includes(key));

const mapValues = <T, U>(values: Record<string, T>, map: (value: T) => U) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, map(v)]));

function readSchemas({
  definitions = {},
  properties = {},
}: JsonSchema): ComponentData {
  const pending = new Set<JsonSchema>();

  function resolve(schema: JsonSchema) {
    if (!schema.$ref) return schema;
    const name = schema.$ref.replace("#/definitions/", "");
    if (!Object.hasOwn(definitions, name))
      throw new ModuleError("missing definition " + schema.$ref);
    return definitions[name];
  }

  function nameOf(schema: JsonSchema): string | undefined {
    const target = resolve(schema);
    pending.add(target);
    const { title, type, oneOf } = target;
    if (title || type) return title || type;
    const names = oneOf?.map(nameOf);
    if (names?.every((name) => name !== undefined)) return `(${orList(names)})`;
  }

  function field(schema: JsonSchema): Schema {
    const definition = resolve(schema);
    const all = { ...definition, ...schema };
    if (schema.$ref && (definition.properties || definition.oneOf))
      pending.add(definition);
    const result: Schema = Object.fromEntries(
      shownKeywords.filter((key) => key in all).map((key) => [key, all[key]]),
    );
    const types = all.oneOf?.map((option) => resolve(option).type);
    if (types?.length && types.every((type) => type !== undefined))
      result.type = orList(types);
    const inner = all.items ?? all.additionalProperties;
    const name = typeof inner === "object" && nameOf(inner);
    if (name) result.of = name;
    if (typeof inner === "object" && !inner.$ref) {
      const each = field(inner);
      if (hasDetails(each)) result.each = each;
    }
    const options = schema.oneOf?.map(field);
    if (options?.some(hasDetails)) result.oneOf = options;
    return result;
  }

  function describe(schema: JsonSchema): Schema {
    const { oneOf } = schema;
    const result = field(schema);
    if (oneOf) result.oneOf = oneOf.map(field);
    // Options may repeat one object with different limits.
    const objects = new Set(
      (oneOf ?? [schema]).map(resolve).filter((option) => option.properties),
    );
    if (objects.size === 1) {
      const [{ properties = {}, required }] = objects;
      result.properties = mapValues(properties, field);
      if (required?.length) result.required = required;
    }
    return result;
  }

  const schemas: Record<string, Schema> = {};
  const registered: string[] = [];
  for (const [name, entry] of Object.entries(properties)) {
    if (!entry.$ref) {
      registered.push(name);
      continue;
    }
    const schema = resolve(entry);
    schemas[name] = {
      ...describe(schema),
      description: entry.description || schema.description || "",
      ...(entry.deprecated && { deprecated: true }),
    };
  }

  const types = new Map<string, Schema | undefined>();
  for (const definition of pending) {
    const { title } = definition;
    if (!title) continue;
    const type = describe(definition);
    const same = !types.has(title) || isDeepStrictEqual(types.get(title), type);
    types.set(title, same ? type : undefined);
  }
  return {
    schemas,
    registered,
    types: Object.fromEntries(
      [...types].filter(
        (entry): entry is [string, Schema] => entry[1] !== undefined,
      ),
    ),
  };
}

export function readComponentData({
  schemas,
  vanilla,
  source,
}: NonNullable<DocInput["metadata"]>): ComponentData {
  const parse = <T extends object>(source: string | undefined, name: string) =>
    (source ? parseJson(source, name) : {}) as T;
  return {
    ...readSchemas(parse(schemas, "component schemas")),
    vanilla: parse(vanilla, "vanilla components"),
    ...parse<Source>(source, "source"),
  };
}
