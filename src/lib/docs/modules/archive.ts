import { Parser } from "htmlparser2";

import { isHeading } from "../headings";
import type { ParsedDoc } from "../html/parse";
import { splitLines } from "../text";
import { ModuleError, where, type DocExample } from "./input";
import type { ModuleColumn, ModuleNode } from "./model";

// Every section and unnamed group in the archived doc ends with a pair of
// line breaks, so the owner of each value is explicit.
type Token = { start: number; end: number; text: string } & (
  | { kind: "open" | "close" | "label" | "text" | "code" }
  | { kind: "table" | "/table" | "tr" | "/tr" | "td" | "/td" }
);

const tableTags = new Map<string, readonly [Token["kind"], Token["kind"]]>([
  ["table", ["table", "/table"]],
  ["tr", ["tr", "/tr"]],
  ["td", ["td", "/td"]],
  ["th", ["td", "/td"]],
] as const);
const markup = new Set(
  "a audio b blockquote button code dd del details div dl dt em embed figure hr i iframe img input ins kbd li mark object ol p picture pre s small span strong sub summary sup svg u ul video wbr".split(
    " ",
  ),
);

// Unlike module JSON, the archive can end a line with a lone carriage return.
function splitSource(text: string) {
  return splitLines(text).flatMap((line) => line.split("\r"));
}

// The generator writes every tab as two spaces, not only the indentation.
function normalizeExample(text: string) {
  const rows = splitSource(text);
  while (rows[0] === "") rows.shift();
  while (rows.at(-1) === "") rows.pop();
  return rows.join("\n").replaceAll("\t", "  ");
}

// Use source offsets rather than DOM text so literal placeholders such as
// <float> survive, and code examples keep their original indentation.
function tokenize(source: string, from: number) {
  const tokens: Token[] = [];
  let cursor = from;
  let previousBreak = -1,
    startOfBreak = -1;
  let capture:
    | {
        tag: string;
        kind: Token["kind"];
        start: number;
        inner: number;
        innerEnd?: number;
      }
    | undefined;
  function prose(end: number) {
    const text = source.slice(cursor, end);
    for (const line of splitSource(text)) {
      if (line.trim())
        tokens.push({
          kind: "text",
          text: line,
          start: cursor,
          end: cursor + line.length,
        });
      cursor += line.length;
      if (source[cursor] === "\r") cursor++;
      if (source[cursor] === "\n") cursor++;
    }
    cursor = end;
  }
  function unsupported(): never {
    throw new ModuleError(
      "unsupported markup: " +
        source.slice(from + parser.startIndex, from + parser.endIndex + 1),
    );
  }
  const parser = new Parser({
    onopentag(tag, attrs, implied) {
      const start = from + parser.startIndex,
        end = from + parser.endIndex + 1;

      if (capture && tag === "p" && attrs.id && isHeading(capture.tag)) {
        capture.kind = "open";
        capture.inner = end;
        return;
      }
      if (tag === "br") {
        prose(start);
        cursor = end;
        // Only adjacent opening breaks close a group. Back links already
        // close their group and consume the following pair of breaks.
        if (!implied && previousBreak === start) {
          const back = tokens.at(-1);
          if (
            back?.kind === "close" &&
            back.end === startOfBreak &&
            source.startsWith("<a", back.start)
          )
            back.end = end;
          else
            tokens.push({ kind: "close", text: "", start: startOfBreak, end });
          previousBreak = -1;
        } else {
          previousBreak = implied ? -1 : end;
          startOfBreak = start;
        }
      } else if (isHeading(tag) || tag === "textarea" || tag === "a") {
        if (tag === "a" && attrs.href !== "#Index") unsupported();
        prose(start);
        capture = {
          tag,
          kind:
            tag === "textarea"
              ? "code"
              : tag === "a"
                ? "close"
                : attrs.id
                  ? "open"
                  : "label",
          start,
          inner: end,
        };
      } else if (tableTags.has(tag)) {
        if (
          Object.keys(attrs).some(
            (key) => !["id", "border", "style"].includes(key),
          )
        )
          throw new ModuleError(
            "unsupported table markup: " + source.slice(start, end),
          );
        prose(start);
        tokens.push({
          kind: tableTags.get(tag)![0],
          text: "",
          start,
          end,
        });
        cursor = end;
      } else if (tag === "thead" || tag === "tbody") {
        prose(start);
        cursor = end;
      } else {
        // A bare placeholder such as <if true> parses as a tag with a boolean
        // attribute.
        if (markup.has(tag) || source.slice(start, end).includes("="))
          unsupported();
      }
    },
    ontext(text) {
      if (
        capture?.kind !== "code" &&
        text !==
          source.slice(from + parser.startIndex, from + parser.endIndex + 1)
      )
        unsupported();
    },
    oncomment: unsupported,
    onprocessinginstruction: unsupported,
    onclosetag(tag, implied) {
      if (implied || tag === "br") return;
      const start = from + parser.startIndex,
        end = from + parser.endIndex + 1;
      if (capture && tag === "p") {
        capture.innerEnd = start;
        return;
      }
      if (capture?.tag === tag) {
        const { kind, inner, innerEnd } = capture;
        const text = source.slice(inner, innerEnd ?? start);
        if (kind === "close" && text !== "Back to top") unsupported();
        cursor = end;

        if (kind !== "label" || text.trim())
          tokens.push({
            kind,
            text: kind === "close" ? "" : text,
            start: capture.start,
            end: cursor,
          });
        capture = undefined;
      } else if (tableTags.has(tag) || tag === "thead" || tag === "tbody") {
        prose(start);
        if (tableTags.has(tag))
          tokens.push({
            kind: tableTags.get(tag)![1],
            text: "",
            start,
            end,
          });
        cursor = end;
      } else unsupported();
    },
  });
  parser.end(source.slice(from));
  if (capture) throw new ModuleError("unclosed " + capture.tag);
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
    for (const line of splitSource(value)) if (line.trim()) take("text", line);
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
