import { DomUtils, parseDocument as parseHtml } from "htmlparser2";

import type { SidebarStructure } from "../types";
import { ModuleError, where } from "./input";
import {
  columnLabel,
  descriptionParts,
  inlineParts,
  type ModuleColumn,
  type ModuleDocument,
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

export function collapse(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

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
    /^h[2-6]$/.test(summary.children[0].name) &&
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
        links.push(
          linkKey(visibleText(link), decodeFragment(link.attribs.href)),
        );
      return;
    }
    flush(scope, prefix);
    if (name === "br") return;
    const parent = node.parent as Element | null;
    if (name === "details") checkDisclosure(node);
    if (name === "summary" && parent?.name !== "details")
      throw new ModuleError("summary outside a disclosure");
    if (/^h[1-6]$/.test(name)) {
      const block = { text: collapse(visibleText(node)), ids: getIds(node) };
      blocks.push({
        kind: "heading",
        ...block,
        scope,
        level: Number(name[1]),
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
      const mark = name === "li" ? "- " : name === "ul" ? "" : prefix;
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
}

export function checkOutput(
  { page: root, notices, sidebar }: ModuleDocument,
  output: string,
  markdown: boolean,
) {
  const page = parseHtml(markdown ? Bun.markdown.html(output) : output);
  const fences = markdown
    ? Array.from(
        output.matchAll(/^(`{3,})[^\n`]*\n([^]*?)\n\1$/gm),
        (m) => m[2],
      )
    : [];
  let blocks = readBlocks(page.children, fences);
  let next = 0;
  const top: Owner = { path: [], scope: markdown ? {} : undefined };
  let current = top.scope;
  const targets = ["Index"];
  const references: string[] = [];
  const title = collapse(root.name ?? "");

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
    const names = markdown && path.length > 5 ? path : path.slice(-1);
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
    const items = (["type", "default"] as const).flatMap((key) => {
      const value =
        key === "default" ? (node.default ?? node.fieldDefault) : node.type;
      if (value === undefined || (key === "type" && !value)) return [];
      const label = columnLabel(columns, key);
      return collapse(`${plain(label)}${markdown ? ":" : ""} ${value}`);
    });
    if (!items.length) return;
    const target = node.typeTarget?.id;
    const links = target && node.type ? [linkKey(node.type, target)] : [];
    references.push(...links);
    if (markdown) take("line", items.join(" · "), owner, [], links);
    else
      items.forEach((item, i) =>
        take("line", item, owner, [], i === 0 ? links : []),
      );
  }

  function facts({ facts = [] }: ModuleNode, owner: Owner) {
    if (!facts.length) return;
    const items = facts.map(({ label, values, target }) => {
      if (![label, ...values].every((text) => text.trim()))
        reject(`blank fact "${label}"`, owner);
      const list = values.map(collapse).join(", ");
      return {
        text: collapse(label) + (list && (markdown ? ": " : " ") + list),
        links: target === undefined ? [] : [linkKey(label, target)],
      };
    });
    const links = items.flatMap((item) => item.links);
    references.push(...links);
    if (markdown)
      take("line", items.map(({ text }) => text).join(" · "), owner, [], links);
    else
      for (const { text, links } of items) take("line", text, owner, [], links);
  }

  function content(node: ModuleNode, owner: Owner) {
    line(node.description_title, owner);
    for (const { kind, text } of descriptionParts(node.description ?? [])) {
      if (kind === "code") take("code", text, owner);
      else line(text, owner, true);
    }
    facts(node, owner);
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
      facts(example, owner);
      take("code", text.join("\n"), owner);
    }
  }

  function children(node: ModuleNode, owner: Owner) {
    const { nodes = [], layout, columns = [] } = node;
    if (!nodes.length) return;
    if (layout === "table" && (!markdown || blocks[next]?.kind === "table"))
      return table(nodes, columns, owner);
    if (layout) labels(nodes, columns, owner);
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

  function labels(nodes: ModuleNode[], columns: ModuleColumn[], owner: Owner) {
    const text =
      "Columns: " + columns.map(({ label }) => plain(label)).join(", ");
    if (blocks[next]?.text === text) take("line", text, owner);
    else
      for (const { key, label } of columns)
        if (
          key === "name" || key === "description"
            ? label.toLowerCase() !== key
            : !nodes.some((node) => node[key])
        )
          reject(`missing column "${label}"`, owner);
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
    const owner = { path, scope: markdown ? {} : scope };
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
      if (target.join("\n") !== (id ?? "")) reject("wrong row target", cell);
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
    if (next < blocks.length)
      reject(`unexpected "${blocks[next].text}"`, owner);
    ({ blocks, next, current } = outer);
  }

  const own = root.id === undefined ? [] : [root.id];
  targets.push(...own);
  if (!markdown) take("line", "", top, ["Index"]);
  const first = take(
    "heading",
    plain(title),
    top,
    markdown ? ["Index", ...own] : own,
  );
  checkLevel(first, [], top);
  for (const notice of notices) line(notice, top);
  metadata(root, [], top);
  content(root, top);
  if (next < blocks.length || fences.length)
    reject(`unexpected "${blocks[next]?.text}"`, top);

  const ids = page.children.flatMap((node) =>
    "attribs" in node ? getIds(node) : [],
  );
  const unique = new Set(ids);
  if (unique.size !== ids.length || ids.join("\n") !== targets.join("\n"))
    reject("targets are missing, repeated or out of order", top);
  const links = DomUtils.getElementsByTagName("a", page).flatMap((link) => {
    if (link.attribs.href === undefined) return [];
    const id = decodeFragment(link.attribs.href);
    if (!unique.has(id)) reject("broken link to " + id, top);
    if (markdown || isLink(link)) return [linkKey(visibleText(link), id)];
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

function decodeFragment(href: string) {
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
