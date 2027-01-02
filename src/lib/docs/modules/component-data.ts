import { isDeepStrictEqual } from "node:util";

import { ModuleError } from "./input";

export interface Schema {
  type?: string;
  title?: string;
  items?: string;
  valueType?: string;
  description?: string;
  deprecated?: boolean;
  default?: unknown;
  properties?: Record<string, Schema>;
  required?: string[];
  oneOf?: Schema[];
  enum?: unknown[];
  "x-underlying-type"?: string;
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
  fields?: string[];
  example?: { identifier: string; value: unknown };
}

export interface ComponentData {
  schemas: Record<string, Schema>;
  types?: Record<string, Schema>;
  vanilla?: Record<string, VanillaComponent>;
}

type Nested = "items" | "properties" | "oneOf";
interface JsonSchema extends Omit<Schema, Nested> {
  $ref?: string;
  items?: JsonSchema;
  additionalProperties?: JsonSchema | boolean;
  properties?: Record<string, JsonSchema>;
  oneOf?: JsonSchema[];
  definitions?: Record<string, JsonSchema>;
}

const shown = [
  "type",
  "title",
  "description",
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
  "x-underlying-type",
] as const;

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

  function field(schema: JsonSchema): Schema {
    const definition = resolve(schema);
    const all = { ...definition, ...schema };
    if (schema.$ref && (definition.properties || definition.oneOf))
      pending.add(definition);
    const result: Schema = Object.fromEntries(
      shown.filter((key) => key in all).map((key) => [key, all[key]]),
    );
    const types = all.oneOf?.map((option) => resolve(option).type);
    if (types?.length && types.every(Boolean))
      result.type = [...new Set(types)].join(" or ");
    if (typeof all.additionalProperties === "object") {
      const { type } = resolve(all.additionalProperties);
      if (type) result.valueType = type;
    }
    if (all.type === "array" && all.items) {
      const item = resolve(all.items);
      pending.add(item);
      const name = item.title || item.type;
      if (name) result.items = name;
    }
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
  for (const [name, entry] of Object.entries(properties)) {
    if (!entry.$ref) continue;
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
    types: Object.fromEntries(
      [...types].filter(
        (entry): entry is [string, Schema] => entry[1] !== undefined,
      ),
    ),
  };
}

function parse<T>(source: string, name: string) {
  try {
    return JSON.parse(source) as T;
  } catch {
    throw new ModuleError(`invalid JSON in the ${name}`);
  }
}

export function readComponentData([schemas, vanilla]: (
  string | undefined
)[]): ComponentData {
  return {
    ...readSchemas(schemas ? parse(schemas, "component schemas") : {}),
    vanilla: vanilla ? parse(vanilla, "vanilla components") : {},
  };
}
