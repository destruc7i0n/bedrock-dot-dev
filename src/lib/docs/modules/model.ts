import type { SidebarStructure, SidebarStructureGroup } from "../types";
import { ModuleError, type DocExample, type DocNode } from "./input";

export interface ModuleColumn {
  key: "name" | "type" | "default" | "description";
  label: string;
}

export interface ModuleFact {
  label: string;
  values: string[];
  target?: string;
}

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
  // From the schema, not the docs.
  fieldDefault?: string;
  typeTarget?: ModuleNode;
  relatedTypes?: ModuleNode[];
  typeLibrary?: boolean;
  schemaTitle?: string;
  inlineType?: string;
  facts?: ModuleFact[];
}

export interface ModuleArticle {
  page: ModuleNode;
  notices: string[];
}

export interface ModuleDocument extends ModuleArticle {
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
  const split = lines.flatMap((value) => value.split(/\r?\n/));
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

export const columnLabels: Record<ModuleColumn["key"], string> = {
  name: "Name",
  type: "Type",
  default: "Default Value",
  description: "Description",
};

export const columnLabel = (
  columns: ModuleColumn[],
  key: ModuleColumn["key"],
) => columns.find((column) => column.key === key)?.label ?? columnLabels[key];

function getColumns(node: DocNode, rows: DocNode[]): ModuleColumn[] {
  const columns: ModuleColumn[] = [];
  for (const key of ["name", "type", "default", "description"] as const) {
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

const MAX_LEVEL = 6;
export const getChildLevel = (level: number) => Math.min(level + 1, MAX_LEVEL);

export function isPageName(name = "", page = "") {
  const [a, b] = [name, page].map((text) =>
    text.trim().toLowerCase().replace(/s$/, ""),
  );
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
): ModuleDocument {
  const used = new Set(reserved);
  const localTypes = new Map<string, ModuleNode | undefined>();
  const references = new Map<ModuleNode, string>();
  function register(name: string, node: ModuleNode) {
    localTypes.set(name, localTypes.has(name) ? undefined : node);
  }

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
      children.every((child) => !child.name || /^[\w.-]+:\S/.test(child.name));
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
      if (node.level && node.id && name && hasContent(node)) {
        if (owner.name === "Schema" || owner.name === "Feature rule schema")
          register(name, node);
        if (name === "Filters" && roots.includes(node))
          register("Minecraft Filter", node);
      }
      if (node.level && node.type && !node.typeTarget) {
        const type =
          node.type === "Minecraft Filter"
            ? node.type
            : node.type.match(/^Object of type (.+)$/)?.[1];
        if (type) references.set(node, type);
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
  for (const [node, type] of references) {
    const target = localTypes.get(type);
    if (target && target !== node) node.typeTarget = target;
  }
  for (const group of supplements) {
    if (!group.typeLibrary) continue;
    for (const node of group.nodes ?? []) {
      const related = node.relatedTypes ?? [];
      const filters = localTypes.get("Minecraft Filter");
      if (filters && node.name === "Filter Group") related.push(filters);
      for (const other of related) {
        if (other.name && other.id)
          (node.facts ??= []).push({
            label: other.name,
            target: other.id,
            values: [],
          });
      }
    }
  }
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
