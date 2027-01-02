import { isDeepStrictEqual } from "node:util";

import { splitLines } from "../text";
import type { SidebarStructure, SidebarStructureGroup } from "../types";
import { ModuleError, type DocExample, type DocNode } from "./input";

const columnKeys = ["name", "type", "default", "description"] as const;

export interface ModuleColumn {
  key: (typeof columnKeys)[number];
  label: string;
}

export interface ModuleFact {
  label: string;
  values: string[];
  target?: string;
  // The file that each of the values comes from.
  files?: { root: string; paths: string[] };
  // What values are allowed, with the numbers between backticks.
  limit?: boolean;
}

const withoutSpaces = (text: string) => text.replaceAll(" ", "");

export function defaultBlock(text: string) {
  if (
    !(text.length > 24 && text.startsWith("[")) &&
    !(text.startsWith("{") && text.endsWith("}") && text !== "{}")
  )
    return;
  try {
    const value = JSON.parse(text);
    // Avoid changing numeric literals outside JavaScript's precision.
    if (withoutSpaces(JSON.stringify(value)) === withoutSpaces(text))
      return JSON.stringify(value, null, 2);
  } catch {
    // Lists of bare names aren't JSON.
  }
  return text;
}

export const isPicker = ({ values, target }: ModuleFact) =>
  target === undefined && values.length > 12;

export interface ModuleExample extends DocExample {
  facts?: ModuleFact[];
}

export interface ModuleNode extends Omit<DocNode, "nodes" | "examples"> {
  nodes?: ModuleNode[];
  examples?: ModuleExample[];
  id?: string;
  level?: number;
  layout?: "table" | "definitions" | "fields";
  component?: boolean;
  columns?: ModuleColumn[];
  fromSchema?: boolean;
  deprecated?: boolean;
  // From the schema, not the docs.
  fieldDefault?: string;
  typeTarget?: ModuleNode;
  choices?: ModuleNode[];
  // Whether this shape has the fields of its owner.
  hasFields?: boolean;
  typeLibrary?: boolean;
  ref?: { name: string; container?: string };
  inlineType?: string;
  // The array or object that holds the linked type.
  container?: string;
  facts?: ModuleFact[];
}

// Saved pages only keep the ID of a linked type.
export interface PageNode extends Omit<
  ModuleNode,
  "nodes" | "choices" | "typeTarget"
> {
  nodes?: PageNode[];
  choices?: PageNode[];
  typeTarget?: Pick<ModuleNode, "id">;
}

export interface ModuleDoc {
  page: PageNode;
  notices: string[];
}

export interface ModuleModel extends ModuleDoc {
  page: ModuleNode;
  generatedTitle: string;
  sidebar: SidebarStructure;
}

export function visit(node: ModuleNode, visitor: (node: ModuleNode) => void) {
  visitor(node);
  node.nodes?.forEach((child) => visit(child, visitor));
}

export interface TextPart {
  kind: "text" | "code";
  text: string;
}

// The generator only writes bare fences. A labelled or longer one among them
// would pair the wrong lines. Without a bare fence, such a line is literal.
export function descriptionParts(lines: string[]): TextPart[] {
  const parts: TextPart[] = [];
  // Some of Mojang's lines start with a line break that was escaped twice.
  const split = lines
    .flatMap(splitLines)
    .map((line) => line.replace(/^\s*\\n\s*/, ""));
  if (!split.some((line) => line.trim() === "```"))
    return split.map((text) => ({ kind: "text", text }));

  let fence: string[] | undefined;
  for (const line of split) {
    if (line.trim() === "```") {
      if (fence) parts.push({ kind: "code", text: fence.join("\n") });
      fence = fence ? undefined : [];
    } else if (/^\s*`{3,}[^`]*$/.test(line))
      throw new ModuleError("unsupported description fence " + line.trim());
    else if (fence) fence.push(line);
    else parts.push({ kind: "text", text: line });
  }
  if (fence) throw new ModuleError("unclosed description fence");
  return parts;
}

// Some MoLang descriptions have a stray backtick, so an unbalanced line stays
// literal.
export function inlineParts(line: string): TextPart[] {
  const parts = line.split("`");
  if (parts.length % 2 === 0 || parts.some((text, i) => i % 2 && !text.trim()))
    return [{ kind: "text", text: line }];
  return parts
    .map((text, i): TextPart => ({ kind: i % 2 ? "code" : "text", text }))
    .filter(({ text }) => text);
}

const columnLabels: Record<ModuleColumn["key"], string> = {
  name: "Name",
  type: "Type",
  default: "Default Value",
  description: "Description",
};

export const columnLabel = (
  columns: ModuleColumn[],
  key: ModuleColumn["key"],
) => columns.find((column) => column.key === key)?.label ?? columnLabels[key];

// Whether each column has its usual label, or a row shows its own.
export const showsColumns = (nodes: PageNode[], columns: ModuleColumn[]) =>
  columns.every(
    ({ key, label }) =>
      label.toLowerCase() === columnLabels[key].toLowerCase() ||
      ((key === "type" || key === "default") &&
        nodes.some((node) => !node.fromSchema && node[key])),
  );

// Without a note like "(See JSON Schema since 1.21.100)".
export const shortName = (name: string) => name.split(" (", 1)[0];

// A linked type and its field can have the same long list of values, so the
// Markdown only lists them once.
export function markdownFacts({ facts = [], typeTarget }: ModuleNode) {
  const { name, facts: shared = [] } = typeTarget ?? {};
  return facts.map((fact): ModuleFact => {
    if (!isPicker(fact) || !shared.some((f) => isDeepStrictEqual(f, fact)))
      return fact;
    return { label: `${fact.label}: see \`${name}\``, values: [], limit: true };
  });
}

export function namedType({ type = "", typeTarget, container }: ModuleNode) {
  const { name } = typeTarget ?? {};
  if (!name || type.includes(name)) return;
  return container ? `${container} of ${name}` : name;
}

export function fieldColumns(nodes: PageNode[], columns: ModuleColumn[]) {
  // Nested rows share these columns, so keep them all.
  const nested = nodes.some((node) => node.typeTarget || node.nodes?.length);
  return columnKeys
    .filter(
      (key) =>
        nested ||
        key === "name" ||
        key === "description" ||
        columns.some((column) => column.key === key) ||
        nodes.some((node) =>
          key === "type"
            ? node.type
            : (node.default ?? node.fieldDefault) !== undefined,
        ),
    )
    .map((key) => ({ key, label: columnLabel(columns, key) }));
}

function getColumns(node: DocNode, rows: DocNode[]): ModuleColumn[] {
  const columns: ModuleColumn[] = [];
  for (const key of columnKeys) {
    const label = node[`table_${key}_title`];
    const used = rows.some(
      (row) =>
        row[key] !== undefined ||
        (key === "description" &&
          (row.nodes?.length ||
            row.examples?.length ||
            row.description_title ||
            row.nodes_title ||
            row.examples_title)),
    );
    if (label !== undefined || used)
      columns.push({ key, label: label ?? columnLabels[key] });
  }
  return columns;
}

const isTyped = (node: DocNode) =>
  node.type !== undefined || node.default !== undefined;

const hasDetails = (node: DocNode) =>
  !!node.nodes?.length ||
  !!node.examples?.some((e) => e.name || e.text.length > 1);

// The generator labels every list of properties this way. Other tables are
// registries with labels of their own, some with thousands of rows.
function isPropertyList(columns: ModuleColumn[] = []) {
  return (
    columns.some(({ key, label }) => key === "type" && label === "Type") &&
    columns.every(({ key, label }) => key !== "name" || label === "Name")
  );
}

function getLayout(
  { nodes = [], nodes_as_table }: DocNode,
  columns: ModuleColumn[] | undefined,
  inSection: boolean,
): ModuleNode["layout"] {
  const plain = nodes_as_table ? "table" : undefined;
  if (!nodes.every((node) => node.name?.trim())) return plain;
  if (inSection)
    return nodes.some(isTyped) || nodes.some(hasDetails) ? "fields" : plain;
  if (!nodes_as_table) return;
  const owners = nodes.filter((node) => node.nodes?.some(isTyped)).length;
  if (owners >= 3 && owners * 3 >= nodes.length) return "definitions";
  return isPropertyList(columns) || nodes.some(hasDetails) ? "fields" : "table";
}

const typeSections = ["Schema", "Feature rule schema"];
const typePrefix = "Object of type ";

// The docs, their own section and the schemas each have a name for this type.
export const filters = {
  label: "Minecraft Filter",
  section: "Filters",
  schema: "Filter Group",
};

const MAX_LEVEL = 6;
export const getChildLevel = (level: number) => Math.min(level + 1, MAX_LEVEL);

const namespaceChars = "abcdefghijklmnopqrstuvwxyz0123456789_.-";
export function namespacePrefix(name: string) {
  const colon = name.indexOf(":");
  if (colon < 1 || !name[colon + 1]?.trim()) return "";
  const namespace = name.slice(0, colon);
  for (const char of namespace.toLowerCase())
    if (!namespaceChars.includes(char)) return "";
  return namespace + ":";
}

export function isPageName(name = "", page = "") {
  const [a, b] = [name, page].map((text) => {
    const lower = text.trim().toLowerCase();
    return lower.endsWith("s") ? lower.slice(0, -1) : lower;
  });
  return a !== "" && a === b;
}

interface Outline {
  page: ModuleNode;
  roots: ModuleNode[];
}

const hasContent = (node: ModuleNode) =>
  !!(node.description?.length || node.nodes?.length || node.examples?.length);

const ownsProperties = ({ layout, columns }: ModuleNode) =>
  layout === "fields" || (layout === "table" && isPropertyList(columns));

export function createOutline(name: string, nodes: DocNode[]): Outline {
  function convert(node: DocNode, level: number, inSection: boolean) {
    const { nodes: children = [], ...content } = node;
    const result: ModuleNode = { ...content };
    if (!children.length) return result;
    if (node.nodes_as_table) result.columns = getColumns(node, children);
    const layout = getLayout(node, result.columns, inSection);
    if (layout) result.layout = layout;
    const nested = layout ? layout !== "table" : inSection;
    result.nodes = children.map((child) => {
      if (!child.name?.trim()) return convert(child, level, nested);
      const below = getChildLevel(level);
      if (layout === "table") return convert(child, level, nested);
      return { level: below, ...convert(child, below, nested) };
    });
    return result;
  }
  const wrapped = nodes.length === 1 && isPageName(nodes[0].name, name);
  const root = wrapped ? nodes[0] : { name, nodes };
  const page = { level: 1, ...convert(root, 1, false) };
  return { page, roots: wrapped ? [page] : (page.nodes ?? []) };
}

interface Archive {
  supplements?: ModuleNode[];
  title: string;
  notices: string[];
  sidebar: SidebarStructure;
  ids: ReadonlyMap<ModuleNode, string>;
  rowHeadings?: ReadonlySet<string>;
  reserved: Iterable<string>;
}

export function allocateId(used: Set<string>, name: string): string {
  const base = name.replace(/\s+/g, "-");
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  used.add(id);
  return id;
}

function linkLocalTypes(roots: ModuleNode[], supplements: ModuleNode[]) {
  const sections = [...roots, ...supplements];
  const types = new Map<string, ModuleNode | undefined>();
  function register(node: ModuleNode, name = node.name?.trim()) {
    if (name && node.level && node.id && hasContent(node))
      types.set(name, types.has(name) ? undefined : node);
  }
  for (const root of roots)
    if (root.name?.trim() === filters.section) register(root, filters.label);
  for (const section of sections)
    visit(section, ({ name = "", nodes = [] }) => {
      if (typeSections.includes(name)) nodes.forEach((node) => register(node));
    });

  for (const section of sections)
    visit(section, (node) => {
      const { type = "", level, typeTarget } = node;
      if (!level || typeTarget) return;
      if (type !== filters.label && !type.startsWith(typePrefix)) return;
      const target = types.get(type.replace(typePrefix, ""));
      if (target !== node) node.typeTarget = target;
    });

  const section = types.get(filters.label);
  const library = supplements.find(({ typeLibrary }) => typeLibrary);
  const schema = library?.nodes!.find(({ name }) => name === filters.schema);
  if (section && schema)
    (schema.facts ??= []).push({
      label: section.name!,
      target: section.id,
      values: [],
    });
}

export function createModel(
  { page, roots }: Outline,
  {
    title,
    notices,
    sidebar,
    ids,
    rowHeadings,
    reserved,
    supplements = [],
  }: Archive,
): ModuleModel {
  const used = new Set(reserved);

  // New targets are named by their owner, never by the layout or the entries
  // around them, so they survive changes elsewhere in the list.
  function assign(
    owner: ModuleNode,
    scope: string,
    level: number,
    nested = false,
  ) {
    const children = owner.nodes ?? [];
    const identifiers =
      !nested &&
      !owner.layout &&
      children.some(ownsProperties) &&
      children.every((child) => !child.name || namespacePrefix(child.name));
    for (const node of children) {
      const name = node.name?.trim();
      const id = ids.get(node);
      if (id !== undefined) {
        node.id = id;
        if (rowHeadings?.has(id)) node.level = getChildLevel(level);
      } else if (
        name &&
        (owner.layout !== "table" ||
          isPropertyList(owner.columns) ||
          hasDetails(node))
      )
        node.id = allocateId(used, `${scope}.${name}`);
      if (node.fieldDefault !== undefined) {
        const column = owner.columns?.find((c) => c.key === "default");
        // Some modules repurpose the default column for other information.
        if (column && column.label !== columnLabels.default)
          delete node.fieldDefault;
      }
      if (!nested && name && node !== page) {
        const definition = owner.layout === "definitions" || identifiers;
        if (
          definition ? hasContent(node) : !owner.layout && ownsProperties(node)
        )
          node.component = true;
      }
      assign(
        node,
        node.id ?? scope,
        node.level ?? level,
        nested || !!owner.layout || !!node.component,
      );
    }
  }
  // Without an owner, a name like "version" could match an ID elsewhere on the
  // site's pages.
  const sections = [...roots, ...supplements];
  assign({ nodes: sections }, "module", 1);
  linkLocalTypes(roots, supplements);
  if (supplements.length) page.nodes = [...(page.nodes ?? []), ...supplements];

  const [generatedTitle = "", name] =
    /^(.+?) DOCUMENTATION\b/.exec(title) ?? [];
  const known = isPageName(name, page.name);
  const rest = known ? title.slice(generatedTitle.length).trim() : title;
  return {
    page,
    generatedTitle: known ? generatedTitle : "",
    notices: rest ? [rest, ...notices] : notices,
    sidebar: addFields(addSections(sidebar, sections, ids), sections),
  };
}

function addSections(
  sidebar: SidebarStructure,
  nodes: ModuleNode[],
  ids: ReadonlyMap<ModuleNode, string>,
): SidebarStructure {
  const order = new Map<string, number>();
  for (const root of nodes)
    visit(root, ({ id }) => {
      if (id !== undefined) order.set(id, order.size);
    });

  const toEntry = ({ id, name }: ModuleNode) => ({ id: id!, title: name! });
  const getSections = (nodes: ModuleNode[]): ModuleNode[] =>
    nodes.flatMap((node) => {
      if (node.typeLibrary) return [];
      if (node.name?.trim()) return [node];
      return node.layout ? [] : getSections(node.nodes ?? []);
    });
  const result = [...sidebar];
  for (const section of getSections(nodes)) {
    if (ids.has(section)) continue;
    const position = order.get(section.id!)!;
    const next = result.findIndex(
      ({ header }) => (order.get(header.id) ?? -1) > position,
    );
    const children = section.layout ? [] : getSections(section.nodes ?? []);
    result.splice(next < 0 ? result.length : next, 0, {
      header: toEntry(section),
      elements: children.filter((node) => !ids.has(node)).map(toEntry),
    });
  }
  return result;
}

function addFields(
  sidebar: SidebarStructure,
  nodes: ModuleNode[],
): SidebarStructure {
  const existing = new Map<string, SidebarStructureGroup | undefined>();
  for (const group of sidebar) {
    for (const { id } of group.elements) existing.set(id, group);
    existing.set(group.header.id, undefined);
  }
  const owners = new Map<string, ModuleNode>();
  for (const root of nodes)
    visit(root, (node) => {
      if (node.id && node.layout) owners.set(node.id, node);
    });

  function getFields(owner: ModuleNode = {}, path = "") {
    const fields: { title: string; id: string }[] = [];
    for (const node of owner.nodes ?? []) {
      const title = path + (node.name ?? "");
      if (node.id && owner.layout && !existing.has(node.id))
        fields.push({ id: node.id, title });
      fields.push(...getFields(node, node.name ? `${title}.` : path));
    }
    return fields;
  }

  function getDefinitions(id: string, group: SidebarStructureGroup) {
    const owner = owners.get(id);
    if (owner?.layout !== "definitions") return [];
    return owner
      .nodes!.filter(
        (node) => !existing.has(node.id!) || existing.get(node.id!) === group,
      )
      .map((node) => ({
        id: node.id!,
        title: node.name!,
        fields: getFields(node),
      }));
  }

  return sidebar.flatMap((group) => {
    const { header, elements } = group;
    const definitions = getDefinitions(header.id, group);
    const groups: SidebarStructure = [{ header, elements: definitions }];
    const listed = new Set(definitions.map(({ id }) => id));
    let divided = definitions.length > 0;
    const fields = new Map(
      elements.map(({ id }) => [id, getFields(owners.get(id))]),
    );
    const searchable = [...fields.values()].some((list) => list.length);
    for (const element of elements) {
      if (listed.has(element.id)) continue;
      const definitions = getDefinitions(element.id, group);
      for (const { id } of definitions) listed.add(id);
      if (definitions.length) divided = true;
      if (divided) groups.push({ header: element, elements: definitions });
      else
        groups[0].elements.push(
          searchable
            ? { ...element, fields: fields.get(element.id)! }
            : element,
        );
    }
    return groups;
  });
}
