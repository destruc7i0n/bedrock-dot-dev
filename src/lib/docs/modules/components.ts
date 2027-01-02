import { isDeepStrictEqual } from "node:util";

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

function shapeLabel(schema: Schema): string | undefined {
  const { type, items, valueType, oneOf, ...details } = schema;
  if (Object.keys(details).length) return;
  if (oneOf) {
    const labels = oneOf.map(shapeLabel);
    if (!labels.every(Boolean)) return;
    return [...new Set(labels)].join(" or ");
  }
  if (items) return `array of ${items}`;
  if (valueType) return `object with ${valueType} values`;
  return type;
}

function coversFields(field: ModuleNode, definition: ModuleNode) {
  if (field.layout !== "fields") return false;
  const visible = new Map(field.nodes?.map((child) => [child.name, child]));
  return definition.nodes?.every((expected) => {
    const actual = visible.get(expected.name);
    if (!actual || actual.typeTarget !== expected.typeTarget) return false;
    if (
      !expected.typeTarget &&
      actual.type?.toLowerCase() !== expected.type?.toLowerCase()
    )
      return false;
    if (
      expected.default !== undefined &&
      (actual.default ?? actual.fieldDefault) !== expected.default
    )
      return false;
    if (
      expected.description?.length &&
      !isDeepStrictEqual(actual.description, expected.description)
    )
      return false;
    return isDeepStrictEqual(actual.facts ?? [], expected.facts ?? []);
  });
}

function badgeLabel(field: ModuleNode, schema: Schema, array: boolean) {
  const { title, properties, ...shape } = schema;
  const target = field.typeTarget!;
  if (target.relatedTypes?.length) return;
  if (properties && target.nodes?.length) {
    if (shape.type !== "object" || shape.oneOf || !coversFields(field, target))
      return;
    const name = title ?? target.name;
    if (name && shapeLabel(shape)) return array ? name + "[]" : name;
    return;
  }
  const label = shapeLabel(shape);
  if (!label || !array) return label;
  return shape.oneOf ? `array of (${label})` : `array of ${label}`;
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
  const fieldTypes = new Map<ModuleNode, Schema>();

  function resolve(title?: string) {
    return title && data.types && Object.hasOwn(data.types, title)
      ? data.types[title]
      : undefined;
  }

  // Schemas may point back to themselves, but following them along existing
  // children always ends.
  function mergeFields(owner: ModuleNode, schema: Schema, append: boolean) {
    if (!owner.level || (owner.nodes?.length && owner.layout !== "fields"))
      return;
    const missing = new Map(Object.entries(schema.properties ?? {}));
    const unmatched: ModuleNode[] = [];
    for (const node of owner.nodes ?? []) {
      if (!node.name) continue;
      const property = missing.get(node.name);
      if (!property) {
        unmatched.push(node);
        continue;
      }
      missing.delete(node.name);
      if (node.default === undefined && property.default !== undefined)
        node.fieldDefault = defaultText(property);
      node.facts = facts(property, schema.required?.includes(node.name));
      const title = property.items ?? property.title;
      const shape = resolve(title);
      // The docs may say "Decimal" where the schema names a shape like
      // FloatRange.
      if (shape && node.type) fieldTypes.set(node, property);
      if (node.nodes?.length) mergeFields(node, shape ?? property, false);
    }

    // Some docs flatten an array's item properties onto the component.
    if (unmatched.length) {
      const arrays = [...missing.values()]
        .map((v) => resolve(v.items)?.properties)
        .filter((p) => p !== undefined);
      if (arrays.length === 1) {
        const fields = arrays[0];
        for (const node of unmatched) {
          if (!node.name || !Object.hasOwn(fields, node.name)) continue;
          const entry = fields[node.name];
          const title = entry.items ?? entry.title;
          if (title && resolve(title)) fieldTypes.set(node, entry);
        }
      }
    }
    if (!append) return;
    for (const [key, value] of missing) {
      const extra = field(key, value, schema.required?.includes(key) ?? false);
      extra.level = getChildLevel(owner.level);
      extra.fromSchema = true;
      owner.layout = "fields";
      (owner.nodes ??= []).push(extra);
    }
  }

  for (const [name, schema] of Object.entries(data.schemas)) {
    if (!name.startsWith("minecraft:")) continue;
    const current = existing.get(name);
    if (current) {
      mergeFields(current, schema, true);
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
  function lookup(name?: string) {
    const shape = resolve(name);
    if (!name || !shape) return;
    if (!types.has(name)) types.set(name, component(name, shape));
    return types.get(name);
  }

  const linked = new Map<ModuleNode, boolean>();
  function link(node: ModuleNode, name: string | undefined, array: boolean) {
    const target = lookup(name);
    if (!target) return;
    node.typeTarget = target;
    linked.set(node, array);
  }

  // Resolve explicit schema references first so the order and anchors of
  // definitions already in the archive stay stable.
  function linkTypes(node: ModuleNode) {
    if (node.type && !node.typeTarget) {
      const item = node.type.toLowerCase().startsWith("array of ")
        ? node.type.slice("array of ".length)
        : undefined;
      const name = item ?? node.schemaTitle;
      link(node, name, !!item);
      if (
        node.typeTarget &&
        name &&
        node.schemaTitle &&
        !node.type.includes(name)
      )
        node.type = `${name} · ${node.type}`;
    }
    node.nodes?.forEach(linkTypes);
  }
  existing.forEach(linkTypes);
  types.forEach(linkTypes);

  // Documentation labels aren't unique. For example, "Minecraft Filter"
  // can be an EntityTypes object or a Filter Group.
  function linkLabels(node: ModuleNode) {
    if (node.level && node.type && !node.typeTarget) {
      const property = fieldTypes.get(node);
      let name = property?.items ?? property?.title;
      if (!name && doc.file === "Entities") {
        if (node.type === "Minecraft Filter") name = "Filter Group";
        if (node.type === "Trigger") name = "ActorDefinitionTrigger";
        if (node.type === "Molang") name = "Molang expression";
      }
      if (name) link(node, name, !!property?.items);
    }
    node.nodes?.forEach(linkLabels);
  }
  linkLabels(page);

  types.forEach((node, name) => {
    linkTypes(node);
    const forms = data.types?.[name]?.oneOf ?? [];
    if (node.nodes?.length || !forms.length) return;
    const alternatives = new Set<ModuleNode>();
    for (const form of forms) {
      const target = lookup(form.title);
      if (target && target !== node) alternatives.add(target);
    }
    if (alternatives.size) node.relatedTypes = [...alternatives];
  });
  for (const [field, array] of linked) {
    const schema = resolve(field.typeTarget?.name);
    if (schema) field.inlineType = badgeLabel(field, schema, array);
  }
  const sections: ModuleNode[] = [...groups].map(([name, nodes]) => ({
    name,
    level: 2,
    layout: "definitions",
    nodes,
    description: [`From Mojang's JSON schemas for Bedrock ${doc.minor}.`],
  }));
  if (types.size)
    sections.push({
      name: "Referenced Types",
      typeLibrary: true,
      level: 2,
      layout: "definitions",
      nodes: [...types.values()],
      description: [`From Mojang's JSON schemas for Bedrock ${doc.minor}.`],
    });
  return sections;
}
