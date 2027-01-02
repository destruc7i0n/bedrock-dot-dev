import type { ParsedDoc } from "../html/parse";
import { ModuleError, where, type DocExample } from "./input";
import type { ModuleColumn, ModuleNode } from "./model";

// Every section and unnamed group in the archived article ends with a pair of
// line breaks, so the owner of each value is explicit.
type Token = { start: number; end: number; text: string } & (
  | { kind: "open" | "close" | "label" | "text" | "code" }
  | { kind: "table" | "/table" | "tr" | "/tr" | "td" | "/td" }
);

const tags =
  /<h[1-6]><p id="[^"]*">(?<open>[^]*?)<\/p><\/h[1-6]>|<h[1-6](?: id="(?<id>[^"]*)")?>(?<label>[^]*?)<\/h[1-6]>|<textarea\b[^>]*>(?<code>[^]*?)<\/textarea>|(?<close><a href="#Index">Back to top<\/a>(?:<br><br>)?|<br><br>)|<(?<part>\/?(?:table|tr|th|td))(?:\s(?:"[^"]*"|[^">])*)?>|<\/?br ?\/? ?>|<\/?t(?:head|body)>|\r\n?|\n/g;

// The generator writes every tab as two spaces, not only the indentation.
function normalizeExample(text: string) {
  return text
    .replaceAll("\r\n", "\n")
    .replaceAll("\t", "  ")
    .replace(/^\n+|\n+$/g, "");
}

const markup =
  /<[!/]|<[a-z]+\s[^>]*=|<(?:a|audio|b|blockquote|button|code|dd|del|details|div|dl|dt|em|embed|figure|hr|i|iframe|img|input|ins|kbd|li|mark|object|ol|p|picture|pre|s|small|span|strong|sub|summary|sup|svg|u|ul|video|wbr)(?:\s[^>]*)?\/?>|&#?\w+;/i;
const attribute = /\s(?!(?:style|border|id)=)[^\s>]/;

function tokenize(source: string, from: number) {
  const tokens: Token[] = [];
  function add(kind: Token["kind"], text: string, start: number, end: number) {
    tokens.push({ kind, text, start, end });
  }
  let last = from;
  function prose(end: number) {
    const text = source.slice(last, end);
    if (text.trim()) add("text", text, last, end);
  }
  for (const match of source.slice(from).matchAll(tags)) {
    const start = from + match.index;
    const end = start + match[0].length;
    const { open, id, label, code, close, part } = match.groups!;
    prose(start);
    if (open !== undefined) add("open", open, start, end);
    else if (id !== undefined) add("open", label, start, end);
    else if (label?.trim()) add("label", label, start, end);
    else if (code !== undefined) add("code", code, start, end);
    else if (close) add("close", "", start, end);
    else if (part) {
      if (attribute.test(match[0].replace(/"[^"]*"/g, "")))
        throw new ModuleError("unsupported table markup: " + match[0]);
      add(part.replace("th", "td") as Token["kind"], "", start, end);
    }
    last = end;
  }
  prose(source.length);
  return tokens;
}

function same(a: string | undefined, b: string) {
  return a !== undefined && a.trimEnd() === b.trimEnd();
}

export function matchArchive(
  { source, edits }: ParsedDoc,
  start: number,
  nodes: ModuleNode[],
) {
  const tokens = tokenize(source, start);
  const targets = edits.filter((edit) => "id" in edit && edit.start >= start);
  // A module shows its text literally, so real markup or entities would change.
  const unsupported = tokens.find(
    ({ kind, text }) => kind !== "code" && markup.test(text),
  );
  if (unsupported)
    throw new ModuleError("unsupported markup: " + unsupported.text.trim());

  const ids = new Map<ModuleNode, string>();
  let next = 0;

  function take(kind: Token["kind"], text = "") {
    const token = tokens[next];
    if (token?.kind !== kind || !same(token.text, text)) return false;
    next++;
    return true;
  }

  function reject(reason: string, path: string[]): never {
    const found = tokens.slice(next).find(({ text }) => text.trim());
    const text = found?.text.trim().slice(0, 80) ?? "the end";
    throw new ModuleError(`${reason}${where(path)}, found "${text}"`);
  }

  function target(node: ModuleNode, from: number, to: number) {
    const found = targets.filter((t) => t.start >= from && t.start <= to);
    if (found.length > 1)
      throw new ModuleError("ambiguous target " + node.name);
    if (found[0] && "id" in found[0]) ids.set(node, found[0].id);
  }

  function lines(value = "") {
    for (const line of value.split(/\r\n?|\n/))
      if (line.trim()) take("text", line);
  }

  function examples(list: DocExample[]) {
    for (const { name, text } of list) {
      const at = next;
      if (name?.trim()) take("text", name);
      const token = tokens[next];
      if (
        token?.kind === "code" &&
        normalizeExample(token.text) === normalizeExample(text.join("\n"))
      )
        next++;
      else next = at;
    }
  }

  function content(node: ModuleNode, path: string[]) {
    take("label", node.description_title);
    node.description?.forEach(lines);
    take("label", node.nodes_title);
    if (node.nodes_as_table) table(node, path);
    else for (const child of node.nodes ?? []) section(child, path);
    take("label", node.examples_title);
    examples(node.examples ?? []);
  }

  function section(node: ModuleNode, parent: string[]) {
    const path = node.name ? [...parent, node.name] : parent;
    const from = next;
    const token = tokens[from];
    if (node.name) {
      if (!take("open", node.name)) return;
      target(node, token.start, token.end);
    }
    content(node, path);
    if (!take("close") && (node.name || next > from))
      reject("unmatched content", path);
  }

  function table(node: ModuleNode, path: string[]) {
    if (!take("table")) return;
    const columns: ModuleColumn[] = [];
    if (!take("tr")) reject("missing table header", path);
    while (take("td")) {
      const label = tokens[next]?.kind === "text" ? tokens[next++].text : "";
      const from = columns.length
        ? node.columns!.indexOf(columns.at(-1)!) + 1
        : 0;
      const column = node.columns?.find(
        (c, i) => i >= from && same(c.label, label),
      );
      if (!column) reject(`missing column ${label.trim()}`, path);
      columns.push(column);
      if (!take("/td")) reject("unmatched column", path);
    }
    if (!take("/tr")) reject("unmatched column", path);
    for (const child of node.nodes ?? []) row(child, columns, path);
    if (!take("/table")) reject("unmatched row", path);
  }

  function row(node: ModuleNode, columns: ModuleColumn[], parent: string[]) {
    const at = next;
    const path = [...parent, node.name || "row"];
    if (!take("tr")) return;
    for (const { key, label } of columns) {
      const cell = tokens[next];
      if (!take("td")) reject(`missing ${label} cell`, path);
      if (key === "description") content(node, path);
      else if (tokens[next]?.kind === "text") {
        if (key === "name" && !same(node.name, tokens[next].text)) {
          next = at;
          return;
        }
        if (!take("text", node[key]))
          reject(`changed ${label} "${node[key] ?? ""}"`, path);
      } else if (key === "name" && node.name?.trim()) {
        next = at;
        return;
      }
      if (cell === tokens[at + 1])
        target(node, tokens[at].start, tokens[next]?.start ?? cell.end);
      if (!take("/td")) reject(`unmatched ${label}`, path);
    }
    if (!take("/tr")) reject("unmatched cell", path);
  }

  for (const node of nodes) section(node, []);
  if (next < tokens.length) reject("unmatched content", []);
  if (ids.size !== targets.length)
    throw new ModuleError("target without an owner");
  return ids;
}
