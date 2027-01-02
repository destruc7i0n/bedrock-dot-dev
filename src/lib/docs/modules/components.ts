import type { DocIdentity } from "../types";
import type { ComponentData, Schema } from "./component-data";
import { getChildLevel, type ModuleFact, type ModuleNode } from "./model";

const constraints = {
  minimum: "Minimum",
  maximum: "Maximum",
  exclusiveMinimum: "Greater than",
  exclusiveMaximum: "Less than",
  minLength: "Minimum length",
  maxLength: "Maximum length",
  minItems: "Minimum items",
  maxItems: "Maximum items",
  multipleOf: "Multiple of",
  pattern: "Pattern",
} as const;

function facts(schema: Schema, required = false): ModuleFact[] {
  const result: ModuleFact[] = [];
  if (required) result.push({ label: "Required", values: [] });
  for (const key of Object.keys(constraints) as (keyof typeof constraints)[]) {
    const value = schema[key];
    if (value !== undefined)
      result.push({ label: constraints[key], values: [String(value)] });
  }
  if (schema.valueType)
    result.push({ label: "Object values", values: [schema.valueType] });
  for (const option of schema.oneOf ?? []) {
    for (const fact of facts(option)) {
      const kind = typeName(option);
      result.push({
        ...fact,
        label: kind ? `${kind} · ${fact.label}` : fact.label,
      });
    }
  }
  if (schema.enum?.length)
    result.push({
      label: "Allowed values",
      values: schema.enum.map((value) => JSON.stringify(value)),
    });
  return result;
}

function typeName(schema: Schema): string | undefined {
  if (schema.items) return `array of ${schema.items}`;
  if (schema.oneOf) {
    const names = schema.oneOf.map(typeName);
    if (names.every(Boolean)) return [...new Set(names)].join(" or ");
  }
  return schema.type ?? schema.title;
}

// Mojang serializes float32 defaults as doubles. Use the shortest precision
// that round-trips to the same float, e.g. 0.6 for 0.6000000238418579.
function defaultText(schema: Schema) {
  const value = schema.default;
  if (
    schema["x-underlying-type"] === "float" &&
    typeof value === "number" &&
    Math.fround(value) === value
  ) {
    for (let digits = 1; digits <= 9; digits++) {
      const short = Number(value.toPrecision(digits));
      if (Math.fround(short) === value) return String(short);
    }
  }
  return JSON.stringify(value);
}

function field(name: string, schema: Schema, required: boolean): ModuleNode {
  return {
    name,
    level: 4,
    type: typeName(schema),
    schemaTitle: schema.title,
    default: defaultText(schema),
    description: schema.description?.split(/\r?\n/),
    facts: facts(schema, required),
  };
}

function component(name: string, schema: Schema): ModuleNode {
  const nodes = Object.entries(schema.properties ?? {}).map(([key, value]) =>
    field(key, value, schema.required?.includes(key) ?? false),
  );
  const description = schema.description?.split(/\r?\n/) ?? [];
  if (schema.deprecated) description.unshift("Deprecated.");
  return {
    name,
    level: 3,
    component: true,
    description,
    type: typeName(schema),
    facts: facts(schema),
    layout: "fields",
    nodes,
    nodes_title: schema.oneOf && nodes.length ? "Object properties" : undefined,
  };
}

export function componentSections(
  page: ModuleNode,
  doc: DocIdentity,
  data: ComponentData,
): ModuleNode[] {
  const server =
    doc.file === "Entities"
      ? page.nodes?.find((n) => n.name === "Server Entity Documentation")
      : page;
  const existing = new Map<string, ModuleNode>();
  for (const group of server?.nodes ?? []) {
    if (
      ![
        "AI Goals",
        "Components",
        "Properties",
        "Block Components",
        "Block Trigger Components",
      ].includes(group.name ?? "")
    )
      continue;
    for (const node of group.nodes ?? []) {
      const id = node.name?.replace(/ \(See JSON Schema since [\d.]+\)$/, "");
      if (id?.startsWith("minecraft:")) existing.set(id, node);
    }
  }
  const groups = new Map<string, ModuleNode[]>();
  for (const [name, schema] of Object.entries(data.schemas)) {
    if (!name.startsWith("minecraft:")) continue;
    const current = existing.get(name);
    if (current) {
      if (
        !current.level ||
        (current.nodes?.length && current.layout !== "fields")
      )
        continue;
      for (const [key, value] of Object.entries(schema.properties ?? {})) {
        const required = schema.required?.includes(key) ?? false;
        const prop = current.nodes?.find((node) => node.name === key);
        if (prop) {
          prop.facts = facts(value, required);
        } else {
          const extra = field(key, value, required);
          extra.level = getChildLevel(current.level);
          extra.fromSchema = true;
          current.layout = "fields";
          (current.nodes ??= []).push(extra);
        }
      }
      continue;
    }
    const title =
      doc.file === "Item"
        ? "Item Components"
        : doc.file === "Blocks"
          ? "Additional Block Components"
          : name.startsWith("minecraft:behavior.")
            ? "Additional AI Goals"
            : "Additional Entity Components";
    const node = component(name, schema);
    const nodes = groups.get(title) ?? [];
    nodes.push(node);
    groups.set(title, nodes);
    existing.set(name, node);
  }
  for (const [name, { example }] of Object.entries(data.vanilla ?? {})) {
    const node = existing.get(name);
    if (!node?.level || node.examples?.length || !example) continue;
    node.examples = [
      {
        facts: [
          { label: "Vanilla example from", values: [example.identifier] },
        ],
        text: JSON.stringify({ [name]: example.value }, null, 2).split("\n"),
      },
    ];
  }
  const types = new Map<string, ModuleNode>();
  const linkTypes = (node: ModuleNode) => {
    const name = node.type?.match(/^array of (.+)$/i)?.[1] ?? node.schemaTitle;
    if (node.type && name && data.types && Object.hasOwn(data.types, name)) {
      if (!types.has(name)) types.set(name, component(name, data.types[name]));
      node.typeTarget = types.get(name);
      if (node.schemaTitle && !node.type.includes(name))
        node.type = `${name} · ${node.type}`;
    }
    node.nodes?.forEach(linkTypes);
  };
  existing.forEach(linkTypes);
  types.forEach(linkTypes);
  if (types.size) groups.set("Referenced Types", [...types.values()]);
  return [...groups].map(([name, nodes]) => ({
    name,
    level: 2,
    layout: "definitions",
    nodes,
    description: [`From Mojang's JSON schemas for Bedrock ${doc.minor}.`],
  }));
}
