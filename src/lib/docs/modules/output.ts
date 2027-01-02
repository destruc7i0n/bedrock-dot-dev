import { DomUtils, parseDocument as parseHtml } from "htmlparser2";

import { headingLevels } from "../headings";
import { collapse } from "../text";
import type { SidebarStructure } from "../types";
import { ModuleError, where } from "./input";
import {
  columnLabel,
  defaultBlock,
  descriptionParts,
  fieldColumns,
  inlineParts,
  isPicker,
  markdownFacts,
  namedType,
  shortName,
  showsColumns,
  type ModuleColumn,
  type ModuleModel,
  type ModuleNode,
} from "./model";

type Node = ReturnType<typeof parseHtml>["children"][number];
type Element = Extract<Node, { attribs: object }>;

interface Block {
  kind: "heading" | "line" | "code" | "table";
  text: string;
  ids: string[];
  links?: string[];
  scope?: Element;
  level?: number;
  disclosure?: boolean;
  rows?: { ids: string[]; cells: Cell[] }[];
}
interface Cell {
  element: Element;
  text: string;
  ids: string[];
  blocks: Block[];
}

interface Item {
  text: string;
  links: string[];
  nested?: boolean;
}

const linkKey = (text: string, target: string) =>
  `${collapse(text)}\n${target}`;

const isLink = (node: Element) =>
  node.name === "a" &&
  node.attribs.href !== undefined &&
  node.attribs.class !== "hash-link";

const inlineTags = new Set(["a", "code", "strong", "em"]);
const groupTags = new Set([
  ...["div", "section", "ul", "ol", "li", "p", "span"],
  ...["details", "summary", "module-values"],
]);

function visibleText(node: Node): string {
  if (node.type === "text") return node.data;
  if (!("children" in node)) return "";
  if ("attribs" in node && node.attribs.class === "hash-link") return "";
  return node.children.map(visibleText).join("");
}

function getIds(node: Element) {
  return DomUtils.findAll((e) => e.attribs.id !== undefined, [node]).map(
    (e) => e.attribs.id,
  );
}

function isScope(node: Element) {
  return node.name === "section" || node.name === "td";
}

function outerScope(node: Element | undefined) {
  let parent = node?.parent as Element | null | undefined;
  while (parent && !isScope(parent)) parent = parent.parent as Element | null;
  return parent ?? undefined;
}

function checkDisclosure(node: Element) {
  const [summary, ...body] = node.children;
  const valid =
    node.attribs.class === "module-disclosure" &&
    node.attribs.open !== undefined &&
    (node.parent as Element | null)?.name === "section" &&
    node.parent!.children.length === 1 &&
    summary?.type === "tag" &&
    summary.name === "summary" &&
    summary.children.length === 1 &&
    summary.children[0].type === "tag" &&
    (headingLevels.get(summary.children[0].name) ?? 0) >= 2 &&
    body.length > 0 &&
    !DomUtils.findOne((e) => e.name === "details", body);
  if (!valid) throw new ModuleError("invalid disclosure");
}

function readExample(node: Element) {
  const boxes = DomUtils.getElementsByTagName("pre", node);
  if (boxes.length !== 1) throw new ModuleError("invalid example");
  return DomUtils.textContent(boxes);
}

function readBlocks(nodes: Node[], fences: string[]) {
  const blocks: Block[] = [];
  let text = "";
  let ids: string[] = [];
  let links: string[] = [];

  function flush(scope?: Element, prefix = "") {
    const line = collapse(text);
    if (line || ids.length)
      blocks.push({ kind: "line", text: prefix + line, ids, links, scope });
    text = "";
    ids = [];
    links = [];
  }

  function read(node: Node, scope?: Element, prefix = "") {
    if (node.type === "text") {
      text += node.data;
      return;
    }
    if (!("attribs" in node)) throw new ModuleError("unexpected output markup");
    const { name, attribs } = node;
    if (inlineTags.has(name)) {
      text += visibleText(node);
      ids.push(...getIds(node));
      for (const link of DomUtils.findAll(isLink, [node]))
        links.push(linkKey(visibleText(link), linkTarget(link.attribs.href)));
      return;
    }
    flush(scope, prefix);
    if (name === "br") return;
    const parent = node.parent as Element | null;
    if (name === "details") checkDisclosure(node);
    if (name === "summary" && parent?.name !== "details")
      throw new ModuleError("summary outside a disclosure");
    const level = headingLevels.get(name);
    if (level) {
      const block = { text: collapse(visibleText(node)), ids: getIds(node) };
      blocks.push({
        kind: "heading",
        ...block,
        scope,
        level,
        disclosure: parent?.name === "summary",
      });
    } else if (name === "pre" || attribs.class === "module-example") {
      const code = name === "pre" ? fences.shift() : readExample(node);
      if (code === undefined) throw new ModuleError("unexpected code block");
      blocks.push({ kind: "code", text: code, ids: getIds(node), scope });
    } else if (name === "table") {
      blocks.push({
        kind: "table",
        text: "",
        ids: [],
        scope,
        rows: readRows(node),
      });
    } else if (groupTags.has(name) || name === "td" || name === "th") {
      const inner = isScope(node) ? node : scope;
      const mark =
        name === "li"
          ? prefix + "- "
          : name === "ul"
            ? " ".repeat(prefix.length)
            : prefix;
      for (const child of node.children) read(child, inner, mark);
      flush(inner, mark);
    } else throw new ModuleError("unexpected output element " + name);
  }

  function parts(parent: Element, ...names: string[]) {
    return parent.children.flatMap((child) => {
      if (child.type === "text" && !child.data.trim()) return [];
      if (!("attribs" in child) || !names.includes(child.name))
        throw new ModuleError("unexpected content between table cells");
      return [child];
    });
  }

  function readRows(table: Element) {
    return parts(table, "thead", "tbody")
      .flatMap((group) => parts(group, "tr"))
      .map((row) => ({
        ids: row.attribs.id === undefined ? [] : [row.attribs.id],
        cells: parts(row, "th", "td").map((element) => ({
          element,
          text: collapse(visibleText(element)),
          ids: getIds(element),
          blocks: readBlocks([element], fences),
        })),
      }));
  }

  for (const node of nodes) read(node);
  flush();
  return blocks;
}

interface Owner {
  path: string[];
  scope?: object;
  names?: string[];
}

// Keep the exact source between fences. Markdown-to-HTML conversion can
// change whitespace, and an example can contain shorter runs of backticks.
function readFences(markdown: string) {
  const lines = markdown.split("\n");
  const examples: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const opening = lines[i];
    if (!opening.startsWith("```")) continue;
    let width = 3;
    while (opening[width] === "`") width++;
    if (opening.includes("`", width)) continue;
    const end = lines.indexOf(opening.slice(0, width), i + 1);
    if (end < 0) throw new ModuleError("unclosed code fence");
    examples.push(lines.slice(i + 1, end).join("\n"));
    i = end;
  }
  return examples;
}

export function checkOutput(
  { page: root, notices, sidebar }: ModuleModel,
  output: string,
  markdown: boolean,
) {
  const page = parseHtml(markdown ? Bun.markdown.html(output) : output);
  const fences = markdown ? readFences(output) : [];
  let blocks = readBlocks(page.children, fences);
  let next = 0;
  const top: Owner = { path: [], scope: markdown ? {} : undefined };
  let current = top.scope;
  const targets = ["Index"];
  const references: string[] = [];
  const title = collapse(root.name ?? "");
  const mark = markdown ? ": " : " ";

  function reject(reason: string, { path }: Owner): never {
    const format = markdown ? "Markdown" : "HTML";
    throw new ModuleError(`${format} output: ${reason}${where(path)}`);
  }

  function plain(text = "", prose = markdown) {
    return collapse(
      prose
        ? inlineParts(collapse(text))
            .map((part) => part.text)
            .join("")
        : text,
    );
  }

  function take(
    kind: Block["kind"],
    text: string,
    owner: Owner,
    ids: string[] = [],
    links: string[] = [],
  ) {
    if (markdown) ids = links = [];
    const block = blocks[next];
    if (block?.kind !== kind || block.text !== text)
      reject(
        `expected ${kind} "${text.slice(0, 80)}", found ${block?.kind} "${block?.text.slice(0, 80)}"`,
        owner,
      );
    if (block.ids.join("\n") !== ids.join("\n"))
      reject(`wrong target at "${text.slice(0, 80)}"`, owner);
    if ((block.links ?? []).join("\n") !== links.join("\n"))
      reject(`wrong link in "${text.slice(0, 80)}"`, owner);
    if (
      kind !== "heading" &&
      (markdown ? current : block.scope) !== owner.scope
    )
      reject(`misplaced ${kind} "${text.slice(0, 80)}"`, owner);
    next++;
    return block;
  }

  function line(text: string | undefined, owner: Owner, prose = markdown) {
    const value = plain(text, prose);
    if (value) take("line", value, owner);
  }

  function checkLevel(block: Block | undefined, path: string[], owner: Owner) {
    if (block?.level !== Math.min(path.length + 1, 6))
      reject(`wrong level of "${path.at(-1) ?? title}"`, owner);
  }

  function heading(path: string[], owner: Owner, ids: string[] = []) {
    const name = path.slice(-1);
    const names = owner.names
      ? [...owner.names, ...name]
      : markdown && path.length > 5
        ? path
        : name;
    const text = names.map((name) => plain(name)).join(" > ");
    const block = take("heading", collapse(text), owner, ids);
    checkLevel(block, path, owner);
    return block;
  }

  function resume(name: string, owner: Owner) {
    if (!markdown || current === owner.scope) return false;
    heading([...owner.path, name], owner);
    current = owner.scope;
    return true;
  }

  function metadata(node: ModuleNode, columns: ModuleColumn[], owner: Owner) {
    const target = node.typeTarget?.id;
    const links = target && node.type ? [linkKey(node.type, target)] : [];
    const items: Item[] = [];
    if (node.type) {
      const text = `${plain(columnLabel(columns, "type"))}${mark}${typeText(node)}`;
      items.push({ text, links });
    }
    if (node.deprecated) items.push({ text: "Deprecated", links: [] });
    const value = node.default ?? node.fieldDefault;
    const block = markdown || !value ? undefined : defaultBlock(value);
    if (value !== undefined) {
      const label = plain(columnLabel(columns, "default"));
      items.push({ text: block ? label : label + mark + value, links: [] });
    }
    // Markdown has one list for each section.
    if (markdown) items.push(...factItems(node, owner));
    takeItems(items, owner);
    if (block) take("code", block, owner);
  }

  function typeText(node: ModuleNode) {
    const name = markdown && namedType(node);
    return name ? `${name} (${node.type})` : node.type;
  }

  function takeItems(items: Item[], owner: Owner, bullet = markdown) {
    references.push(...items.flatMap(({ links }) => links));
    for (const { text, links, nested } of items) {
      const mark = bullet ? (nested ? "  - " : "- ") : "";
      take("line", mark + collapse(text), owner, [], links);
    }
  }

  function readFacts(node: ModuleNode, owner: Owner, mark: string) {
    const facts = markdown ? markdownFacts(node) : (node.facts ?? []);
    return facts.map((fact) => {
      const { values, target, files, limit } = fact;
      const label = plain(fact.label, !!limit);
      if (![label, ...values].every((text) => text.trim()))
        reject(`blank fact "${label}"`, owner);
      const list = values.map((value) => collapse(value)).join(", ");
      return {
        text: label + (list && mark + list),
        links:
          target !== undefined
            ? [linkKey(label, target)]
            : files && !markdown && !isPicker(fact)
              ? values.map((value, i) =>
                  linkKey(value, `${files.root}/${files.paths[i]}`),
                )
              : [],
      };
    });
  }

  function factItems(node: ModuleNode, owner: Owner): Item[] {
    const items = (node.choices ?? []).map((choice): Item => {
      const name = collapse(choice.name ?? "");
      const target = choice.typeTarget?.id;
      const details = readFacts(choice, owner, " ");
      const text = details.map(({ text }) => text).join(", ");
      if (!name || (!target && !text)) reject(`blank choice "${name}"`, owner);
      return {
        text: name + (text && mark + text),
        links: target ? [linkKey(name, target)] : [],
        nested: true,
      };
    });
    if (items.length) items.unshift({ text: "One of:", links: [] });
    return [...items, ...readFacts(node, owner, mark)];
  }

  function content(node: ModuleNode, owner: Owner) {
    line(node.description_title, owner);
    for (const { kind, text } of descriptionParts(node.description ?? [])) {
      if (kind === "code") take("code", text, owner);
      else line(text, owner, true);
    }
    if (!markdown) takeItems(factItems(node, owner), owner);
    line(node.nodes_title, owner);
    children(node, owner);
    const { examples = [], examples_title } = node;
    const title = examples_title?.trim();
    const resumed =
      (examples.length || title) && resume(title || "Examples", owner);
    if (!resumed) line(title, owner);
    for (const example of examples) {
      const { name, text } = example;
      line(name, owner);
      takeItems(factItems(example, owner), owner, false);
      take("code", text.join("\n"), owner);
    }
  }

  function children(node: ModuleNode, owner: Owner) {
    const { nodes = [], layout, columns = [] } = node;
    if (!nodes.length) return;
    if (layout === "table" && (!markdown || blocks[next]?.kind === "table"))
      return table(nodes, columns, owner);
    if (layout === "fields" && !markdown)
      for (const { label } of fieldColumns(nodes, columns))
        take("line", collapse(label), owner);
    else if (layout && !showsColumns(nodes, columns)) {
      const labels = columns.map(({ label }) => plain(label));
      take("line", "Columns: " + labels.join(", "), owner);
    }
    for (const child of nodes) {
      if (child.name?.trim() || (markdown && layout))
        section(child, columns, owner);
      else {
        resume(`${owner.path.at(-1) ?? title} (continued)`, owner);
        metadata(child, columns, owner);
        content(child, owner);
      }
    }
  }

  function section(node: ModuleNode, columns: ModuleColumn[], parent: Owner) {
    const path = [...parent.path, collapse(node.name ?? "") || "(unnamed)"];
    const ids = node.id === undefined ? [] : [node.id];
    targets.push(...ids);
    const { scope, disclosure } = heading(path, parent, ids);
    if (!!disclosure !== (!markdown && !!node.component))
      reject("wrong disclosure", { path });
    if (
      !markdown &&
      (!scope || scope === parent.scope || outerScope(scope) !== parent.scope)
    )
      reject("misplaced section", { path });
    const owner: Owner = { path, scope: markdown ? {} : scope };
    const name = path.at(-1)!;
    if (markdown)
      owner.names = node.component
        ? [shortName(name)]
        : parent.names && [...parent.names, name];
    current = owner.scope;
    metadata(node, columns, owner);
    content(node, owner);
  }

  function table(nodes: ModuleNode[], columns: ModuleColumn[], owner: Owner) {
    const [head, ...rows] = take("table", "", owner).rows!;
    const titles = columns.map(({ label }) => plain(label));
    if (head?.cells.map(({ text }) => text).join("\n") !== titles.join("\n"))
      reject("wrong table columns", owner);
    if (rows.length !== nodes.length) reject("wrong number of rows", owner);
    nodes.forEach((node, i) => {
      const { name, type, id } = node;
      const cell = { path: [...owner.path, name ?? `row ${i + 1}`] };
      const { cells, ids } = rows[i];
      const values = {
        name,
        type,
        default: node.default,
        description: [
          node.description_title,
          ...(node.description ?? []),
          ...(node.facts ?? []),
          node.nodes_title,
          ...(node.nodes ?? []),
          node.examples_title,
          ...(node.examples ?? []),
        ].filter((value) => value !== undefined && value !== ""),
      };
      for (const [key, value] of Object.entries(values))
        if (value?.length && !columns.some((c) => c.key === key))
          reject(`${key} without a column`, cell);
      if (cells.length !== columns.length)
        reject("wrong number of cells", cell);
      if (id !== undefined) targets.push(id);
      const target = [...ids];
      columns.forEach(({ key, label }, c) => {
        if (key === "description") return contents(node, cells[c], cell.path);
        const expected =
          key === "name"
            ? plain(name, markdown || !node.level)
            : collapse(node[key] ?? "");
        if (cells[c].text !== expected) reject(`wrong ${label} cell`, cell);
        target.push(...cells[c].ids);
        const [block] = cells[c].blocks;
        if (block?.kind === "heading") checkLevel(block, cell.path, owner);
      });
      if (target.join("\n") !== (markdown ? "" : (id ?? "")))
        reject("wrong row target", cell);
    });
  }

  function contents(
    node: ModuleNode,
    { blocks: cell, element }: Cell,
    path: string[],
  ) {
    const outer = { blocks, next, current };
    const owner = { path, scope: element };
    blocks = cell;
    next = 0;
    current = element;
    content(node, owner);
    if (markdown) takeItems(factItems(node, owner), owner, false);
    if (next < blocks.length)
      reject(`unexpected "${blocks[next].text}"`, owner);
    ({ blocks, next, current } = outer);
  }

  const own = root.id === undefined ? [] : [root.id];
  targets.push(...own);
  if (!markdown) take("line", "", top, ["Index"]);
  const first = take("heading", plain(title), top, own);
  checkLevel(first, [], top);
  for (const notice of notices) line(notice, top);
  metadata(root, [], top);
  content(root, top);
  if (next < blocks.length || fences.length)
    reject(`unexpected "${blocks[next]?.text}"`, top);
  if (markdown) {
    if (DomUtils.getElementsByTagName("a", page).length)
      reject("unexpected link", top);
    return;
  }

  const ids = page.children.flatMap((node) =>
    "attribs" in node ? getIds(node) : [],
  );
  const unique = new Set(ids);
  if (unique.size !== ids.length || ids.join("\n") !== targets.join("\n"))
    reject("targets are missing, repeated or out of order", top);
  const links = DomUtils.getElementsByTagName("a", page).flatMap((link) => {
    if (link.attribs.href === undefined) return [];
    const id = linkTarget(link.attribs.href);
    if (link.attribs.href.startsWith("#") && !unique.has(id))
      reject("broken link to " + id, top);
    if (isLink(link)) return [linkKey(visibleText(link), id)];
    let owner: Element | null = link;
    while (owner && owner.attribs?.id === undefined)
      owner = owner.parent as Element | null;
    if (owner?.attribs.id !== id) reject("broken link to " + id, top);
    return [];
  });
  if (links.join("\n") !== references.join("\n"))
    reject("links are missing, unexpected or out of order", top);
  for (const { id } of sidebarLinks(sidebar))
    if (!unique.has(id)) reject("broken sidebar link to " + id, top);
}

function linkTarget(href: string) {
  if (href.startsWith("https://")) return href;
  if (!href.startsWith("#")) throw new ModuleError("unexpected link " + href);
  try {
    return decodeURIComponent(href.slice(1));
  } catch {
    throw new ModuleError("invalid link " + href);
  }
}

export function sidebarLinks(sidebar: SidebarStructure) {
  return sidebar.flatMap(({ header, elements }) => [
    header,
    ...elements.flatMap((element) => [element, ...(element.fields ?? [])]),
  ]);
}
