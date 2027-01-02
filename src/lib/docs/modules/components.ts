import { PACKS_REPO } from "../../constants/packs";
import { GITHUB_URL } from "../../github/constants";
import type { ComponentPage } from "../paths";
import type { DocIdentity } from "../types";
import type { ComponentData, Schema } from "./component-data";
import {
  filters,
  getChildLevel,
  isPicker,
  visit,
  type ModuleFact,
  type ModuleNode,
} from "./model";
import { containerLabel, readSchema, shapeLabel } from "./schema";

type Ref = NonNullable<ModuleNode["ref"]>;

interface PageConfig {
  section: (name: string) => string;
  // Mojang's vanilla entities use these components.
  entities?: boolean;
  aliases?: Record<string, string>;
}
const pages: Record<ComponentPage, PageConfig> = {
  Item: { section: () => "Item Components" },
  Blocks: { section: () => "Additional Block Components" },
  Entities: {
    entities: true,
    section: (name) =>
      name.startsWith("minecraft:behavior.")
        ? "Additional AI Goals"
        : "Additional Entity Components",
    aliases: {
      [filters.label]: filters.schema,
      Trigger: "ActorDefinitionTrigger",
      Molang: "Molang expression",
    },
  },
};

function componentId(node: ModuleNode) {
  // The rest is a note like "(See JSON Schema since 1.21.100)".
  const name = node.name?.split(" ", 1)[0];
  return name?.startsWith("minecraft:") ? name : undefined;
}

const sharesFields = ({ nodes = [] }: ModuleNode, extra: ModuleNode) =>
  !nodes.length ||
  nodes.some(({ name }) => extra.nodes?.some((node) => node.name === name));

function findDefinitions(page: ModuleNode) {
  const found = new Map<string, ModuleNode>();
  function search(owner: ModuleNode) {
    for (const node of owner.nodes ?? []) {
      const id = node.level ? componentId(node) : undefined;
      if (id) found.set(id, node);
      else if (!node.layout || node.layout === "definitions") search(node);
    }
  }
  search(page);
  return found;
}

const toField = (node: ModuleNode, level: number): ModuleNode => ({
  ...node,
  level,
  nodes: undefined,
});

function toDefinition(name: string, schema: Schema): ModuleNode {
  const {
    type,
    facts,
    choices,
    description,
    deprecated,
    nodes = [],
  } = readSchema(name, schema);
  return {
    name,
    deprecated,
    level: 3,
    component: true,
    description,
    type,
    facts,
    choices,
    layout: "fields",
    nodes: nodes
      .filter(({ deprecated }) => !deprecated)
      .map((node) => toField(node, 4)),
  };
}

function badgeLabel(field: ModuleNode, schema: Schema, container?: string) {
  const target = field.typeTarget!;
  if (target.choices?.some(({ typeTarget }) => typeTarget)) return;
  if (target.nodes?.length) return;
  const shape = { ...schema };
  delete shape.title;
  delete shape.properties;
  const label = shapeLabel(shape);
  if (!label || !container) return label;
  return containerLabel(container, shape.oneOf ? `(${label})` : label);
}

// The docs come first, and the schema adds what they leave out.
function merge(node: ModuleNode, extra: ModuleNode) {
  if (node.default === undefined) node.fieldDefault = extra.default;
  node.facts = extra.facts;
  node.deprecated = extra.deprecated;
  // Some docs already have a section for each shape.
  if (sharesFields(node, extra)) node.choices = extra.choices;
}

function mergeComponent(
  component: ModuleNode,
  extra: ModuleNode,
  schemas: Map<string, Schema>,
  inherited: Map<ModuleNode, Ref>,
) {
  const readType = ({ name }: Ref) => {
    const schema = schemas.get(name);
    return schema && readSchema(name, schema);
  };

  // Documented fields show their whole type in place. Others link to it, as
  // does a list whose items have several shapes.
  function inherit(node: ModuleNode, ref?: Ref) {
    const type = ref && readType(ref);
    if (!type) return false;
    if (node.layout === "fields" && sharesFields(node, type)) {
      mergeFields(node, type, true);
      if (!type.facts?.length && !(ref.container && type.choices?.length)) {
        node.choices = type.choices;
        return true;
      }
    }
    // The docs may say "Decimal" where the schema names a shape like FloatRange.
    inherited.set(node, ref);
    return true;
  }

  // Schemas may point back to themselves, but following them along existing
  // children always ends.
  function mergeFields(owner: ModuleNode, extra: ModuleNode, append: boolean) {
    if (!owner.level || (owner.nodes?.length && owner.layout !== "fields"))
      return;
    const missing = new Map(extra.nodes?.map((node) => [node.name, node]));
    const unmatched: ModuleNode[] = [];
    for (const node of owner.nodes ?? []) {
      if (!node.name) continue;
      const match = missing.get(node.name);
      if (!match) {
        unmatched.push(node);
        continue;
      }
      missing.delete(node.name);
      merge(node, match);
      if (!inherit(node, match.ref))
        mergeFields(node, match, !!node.nodes?.length);
    }

    // Some docs flatten an array's item properties onto the component.
    if (unmatched.length) {
      const items = [...missing.values()]
        .map(({ ref }) => (ref?.container ? readType(ref)?.nodes : undefined))
        .filter((nodes) => nodes?.length);
      if (items.length === 1) {
        for (const node of unmatched)
          inherit(node, items[0]!.find(({ name }) => name === node.name)?.ref);
      }
    }
    if (!append) return;
    for (const node of missing.values()) {
      if (node.deprecated) continue;
      owner.layout = "fields";
      (owner.nodes ??= []).push({
        ...toField(node, getChildLevel(owner.level)),
        fromSchema: true,
      });
    }
  }

  merge(component, extra);
  // Some docs keep the fields in a section like "As an object".
  const names = new Set(extra.nodes?.map(({ name }) => name));
  const section = sharesFields(component, extra)
    ? undefined
    : component.nodes!.find(
        ({ nodes }) =>
          nodes?.length && nodes.every(({ name }) => names.has(name)),
      );
  mergeFields(section ?? component, extra, true);
}

function addVanilla(
  known: Map<string, ModuleNode>,
  { vanilla = {}, commit = "main", entities = {} }: ComponentData,
  withEntities: boolean,
) {
  const root = `${GITHUB_URL}/${PACKS_REPO}/blob/${commit}`;
  for (const [name, { example, used_by }] of Object.entries(vanilla)) {
    const node = known.get(name);
    if (!node) continue;
    if (example && !node.examples?.length)
      node.examples = [
        {
          facts: [
            { label: "Vanilla example from", values: [example.identifier] },
          ],
          text: JSON.stringify({ [name]: example.value }, null, 2).split("\n"),
        },
      ];
    if (used_by?.length && withEntities) {
      const fact: ModuleFact = { label: "Used by", values: used_by };
      if (used_by.every((id) => entities[id])) {
        fact.files = { root, paths: used_by.map((id) => entities[id]) };
        if (isPicker(fact)) fact.label += ` ${used_by.length} entities`;
      }
      (node.facts ??= []).push(fact);
    }
  }
}

function linkTypes(
  page: ModuleNode,
  known: Map<string, ModuleNode>,
  schemas: Map<string, Schema>,
  inherited: Map<ModuleNode, Ref>,
  aliases: Record<string, string>,
) {
  const types = new Map<string, ModuleNode>();
  const linked = new Map<ModuleNode, Ref>();
  function define(name: string) {
    const schema = schemas.get(name);
    if (schema && !types.has(name)) types.set(name, toDefinition(name, schema));
    return types.get(name);
  }
  function link(node: ModuleNode, ref: Ref | undefined) {
    if (!ref || !node.type || node.typeTarget) return;
    const target = define(ref.name);
    if (!target) return;
    node.typeTarget = target;
    linked.set(node, ref);
  }
  const linkOwn = (node: ModuleNode) => link(node, node.ref);
  // Schema references come first, so that the order and anchors of definitions
  // already in the archive stay stable.
  known.forEach((node) => visit(node, linkOwn));
  types.forEach((node) => visit(node, linkOwn));

  // Documentation labels aren't unique. For example, "Minecraft Filter"
  // can be an EntityTypes object or a Filter Group.
  visit(page, (node) => {
    if (!node.level || !node.type) return;
    const alias = Object.hasOwn(aliases, node.type)
      ? { name: aliases[node.type] }
      : undefined;
    link(node, inherited.get(node) ?? alias);
  });

  function linkChoices({ choices = [] }: ModuleNode) {
    for (const choice of choices)
      if (choice.ref) choice.typeTarget = define(choice.ref.name);
  }
  known.forEach((node) => visit(node, linkChoices));
  types.forEach((node) => {
    visit(node, linkOwn);
    visit(node, linkChoices);
  });
  for (const [node, { name, container }] of linked) {
    node.inlineType = badgeLabel(node, schemas.get(name)!, container);
    node.container = container;
  }
  return [...types.values()];
}

export function componentSections(
  page: ModuleNode,
  doc: DocIdentity & { file: ComponentPage },
  data: ComponentData,
): ModuleNode[] {
  const { section, aliases = {}, entities = false } = pages[doc.file];
  const { vanilla = {}, registered = [] } = data;
  const known = findDefinitions(page);
  const schemas = new Map(Object.entries(data.types ?? {}));
  const inherited = new Map<ModuleNode, Ref>();

  const sections = new Map<string, ModuleNode>();
  function add(name: string, description: string, node: ModuleNode) {
    let group = sections.get(name);
    if (!group) {
      group = {
        name,
        level: 2,
        layout: "definitions",
        nodes: [],
        description: [description],
      };
      sections.set(name, group);
    }
    group.nodes!.push(node);
    known.set(node.name!, node);
  }

  const published = `From Mojang's JSON schemas for Bedrock ${doc.minor}.`;
  for (const [name, schema] of Object.entries(data.schemas)) {
    if (!name.startsWith("minecraft:")) continue;
    const current = known.get(name);
    if (current)
      mergeComponent(current, readSchema(name, schema), schemas, inherited);
    else add(section(name), published, toDefinition(name, schema));
  }
  for (const name of entities ? Object.keys(vanilla).sort() : []) {
    if (!name.startsWith("minecraft:") || known.has(name)) continue;
    // Some vanilla entities still use components that Mojang has replaced.
    if (registered.length && !registered.includes(name)) continue;
    add(
      "Vanilla Entity Components",
      "These examples from Mojang's vanilla behavior pack show some of the fields each component can use.",
      { name, level: 3 },
    );
  }

  addVanilla(known, data, entities);
  const types = linkTypes(page, known, schemas, inherited, aliases);
  const result = [...sections.values()];
  if (types.length)
    result.push({
      name: "Referenced Types",
      typeLibrary: true,
      level: 2,
      layout: "definitions",
      nodes: types,
      description: [published],
    });
  return result;
}
