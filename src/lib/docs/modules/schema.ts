import { orList, splitLines } from "../text";
import type { Schema } from "./component-data";
import type { ModuleFact, ModuleNode } from "./model";

// Mojang serializes float32 numbers as doubles. Use the shortest precision
// that round-trips to the same float, e.g. 0.6 for 0.6000000238418579.
function shortFloat<T>(value: T) {
  if (
    typeof value === "number" &&
    !Number.isSafeInteger(value) &&
    Math.fround(value) === value
  ) {
    for (let digits = 1; digits <= 9; digits++) {
      const short = Number(value.toPrecision(digits));
      if (Math.fround(short) === value) return short;
    }
  }
  return value;
}

function range(min?: number, max?: number, unit?: string) {
  const count = (n: number) =>
    `\`${n}\`` + (unit ? ` ${unit}${n === 1 ? "" : "s"}` : "");
  if (min === undefined)
    return max === undefined ? undefined : `at most ${count(max)}`;
  if (max === undefined) return `at least ${count(min)}`;
  return min === max ? `exactly ${count(min)}` : `\`${min}\` to ${count(max)}`;
}

function limits(schema: Schema): string {
  const { pattern } = schema;
  const [min, max, exclusiveMinimum, exclusiveMaximum, multipleOf] = [
    schema.minimum,
    schema.maximum,
    schema.exclusiveMinimum,
    schema.exclusiveMaximum,
    schema.multipleOf,
  ].map(shortFloat);
  const each = schema.each && limits(schema.each);
  return [
    range(min, max),
    exclusiveMinimum !== undefined && `greater than \`${exclusiveMinimum}\``,
    exclusiveMaximum !== undefined && `less than \`${exclusiveMaximum}\``,
    multipleOf !== undefined && `multiple of \`${multipleOf}\``,
    // Any text is at least 0 characters long.
    range(schema.minLength || undefined, schema.maxLength, "character"),
    range(schema.minItems || undefined, schema.maxItems, "item"),
    pattern !== undefined && `matches \`${pattern}\``,
    each && `each ${each}`,
  ]
    .filter(Boolean)
    .join(", ");
}

const phrase = (label: string): ModuleFact => ({
  label,
  values: [],
  limit: true,
});

function facts(schema: Schema, required = false): ModuleFact[] {
  const result: ModuleFact[] = [];
  if (required) result.push({ label: "Required", values: [] });
  const limit = limits(schema);
  if (limit)
    result.push(phrase(limit.charAt(0).toUpperCase() + limit.slice(1)));
  if (schema.enum?.length)
    result.push({
      label: "Allowed values",
      values: schema.enum.map((value) => JSON.stringify(value)),
    });
  return result;
}

export const containerLabel = (type = "", of: string) => `${type} of ${of}`;

function typeName(schema: Schema): string | undefined {
  if (schema.of) return containerLabel(schema.type, schema.of);
  if (schema.oneOf) {
    const names = schema.oneOf.map(typeName);
    if (names.every((name) => name !== undefined)) return orList(names);
  }
  return schema.type ?? schema.title;
}

const unlimited: Record<string, string> = {
  boolean: "`true` or `false`",
  string: "Any text",
  number: "Any number",
  integer: "Any whole number",
  array: "Any number of items",
  object: "A JSON object",
};

function anyValue({ type = "", of }: Schema) {
  if (type === "object" && of) return `Any keys with ${of} values`;
  return unlimited[type] ?? "Any value";
}

function readChoices({ oneOf = [], properties }: Schema): ModuleNode[] {
  const result: ModuleNode[] = [];
  // Mojang repeats some options.
  for (const option of new Map(
    oneOf.map((option) => [JSON.stringify(option), option]),
  ).values()) {
    if (option.type === "object" && properties) continue;
    const { type, of, title } = option;
    const details = facts(option);
    if (option.deprecated) details.unshift({ label: "Deprecated", values: [] });
    // A name without details links to the type.
    const ref = !details.length && title ? { name: title } : undefined;
    const name = ref?.name ?? typeName({ type, of }) ?? title ?? "value";
    if (!ref && !details.length) details.push(phrase(anyValue(option)));
    result.push({ name, facts: details, ref });
  }
  // The fields come right after the last choice.
  if (properties && oneOf.some(({ type }) => type === "object"))
    result.push({
      name: "object",
      facts: [phrase("With these fields")],
      hasFields: true,
    });
  return result.length > 1 ? result : [];
}

const plainKeys = ["type", "of", "each", "oneOf"];
const isPlain = (schema: Schema): boolean =>
  Object.keys(schema).every((key) => plainKeys.includes(key)) &&
  (!schema.each || isPlain(schema.each)) &&
  (schema.oneOf ?? []).every(isPlain);

export const shapeLabel = (schema: Schema) =>
  isPlain(schema) ? typeName(schema) : undefined;

function defaultText(schema: Schema) {
  // Mojang writes unset properties as null.
  return JSON.stringify(schema.default, (key, item) =>
    key && item === null ? undefined : shortFloat(item),
  );
}

export function readSchema(
  name: string,
  schema: Schema,
  required = false,
): ModuleNode {
  const ref = schema.of ?? schema.title;
  return {
    name,
    type: typeName(schema),
    default: defaultText(schema),
    deprecated: schema.deprecated,
    description:
      schema.description === undefined
        ? undefined
        : splitLines(schema.description),
    facts: facts(schema, required),
    choices: readChoices(schema),
    ref:
      ref === undefined
        ? undefined
        : { name: ref, container: schema.of && schema.type },
    nodes: Object.entries(schema.properties ?? {}).map(([key, value]) =>
      readSchema(key, value, schema.required?.includes(key)),
    ),
  };
}
