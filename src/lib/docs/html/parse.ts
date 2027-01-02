import { Parser } from "htmlparser2";

import type { CodeLanguage } from "../highlight";
import type { Heading } from "../types";
import { assignAnchors } from "./anchors";
import { Tables, type IndexGroup } from "./tables";

type Range = { start: number; end: number };
// A source range to replace. Headings and prose can contain further edits.
export type Edit = Range &
  (
    | {
        kind: "heading";
        level: number;
        id: string;
        parent?: string;
        content: Range;
      }
    | { kind: "code"; source: string; language?: CodeLanguage }
    | { kind: "query"; name: string; id: string; section: string }
    | { kind: "idAttribute"; id: string }
    | { kind: "remove" | "prose" }
  );

export interface ParsedDoc {
  source: string;
  headings: Heading[];
  index: Map<string, IndexGroup>;
  sections: Map<string, Set<string>>;
  edits: Edit[];
}

const presentation = new Set([
  "style",
  "border",
  "cols",
  "rows",
  "readonly",
  "bgcolor",
  "align",
  "valign",
  "width",
  "height",
  "cellpadding",
  "cellspacing",
]);
const levels = new Map(
  ["h1", "h2", "h3", "h4", "h5", "h6"].map((name, i) => [name, i + 1]),
);

// Only track the generator's structural elements. Documents also contain
// literal examples like <float> that never have a corresponding close tag.
export function parseDocument(source: string, file: string, markdown = false) {
  const doc: ParsedDoc = {
    source,
    headings: [],
    index: new Map(),
    sections: new Map(),
    edits: [],
  };
  const { edits } = doc;
  const parents: string[] = [];
  let heading:
    | {
        start: number;
        level: number;
        id: string;
        text: string;
        inner: number;
        innerEnd?: number;
      }
    | undefined;
  let code: { start: number; inner: number } | undefined;
  let pre: { start: number; text: string; language: CodeLanguage } | undefined;
  let link: { start: number; href: string; text: string } | undefined;
  const tables = new Tables(doc, file);

  let idAttribute: Range | undefined;

  let proseStart: number | undefined;
  let hasText = false;

  function endProse(end: number) {
    if (proseStart !== undefined && hasText && end > proseStart)
      edits.push({ kind: "prose", start: proseStart, end });
    proseStart = undefined;
    hasText = false;
  }

  function closeHeading(start: number, end: number) {
    if (!heading) return;
    const { level, id, inner, innerEnd = start } = heading;
    const title = heading.text.trim();
    if (title) doc.headings.push({ level, title });
    // Empty headings between an introduction and its example are not section breaks.
    if (!title && !source.slice(inner, innerEnd).trim()) {
      edits.push({ kind: "remove", start: heading.start, end });
      heading = undefined;
      return;
    }
    if (!tables.inside) endProse(heading.start);
    parents.length = level - 1;
    if (id)
      edits.push({
        kind: "heading",
        start: heading.start,
        end,
        level,
        id,
        parent: parents.findLast(Boolean),
        content: { start: inner, end: innerEnd },
      });
    parents.push(id);
    tables.heading(level, id || title);
    if (!tables.inside) proseStart = end;
    heading = undefined;
  }

  function closeLink(end: number) {
    if (!link) return;
    const { start, href, text } = link;
    link = undefined;
    tables.indexLink(href, text);
    if (text.trim() === "Back to top") {
      if (source.startsWith("<br>", end)) end += 4;
      else if (source.startsWith("<br/>", end)) end += 5;
      edits.push({ kind: "remove", start, end });
    }
  }

  // htmlparser2 reports inclusive end offsets. Convert once to slice bounds.
  const parser = new Parser({
    onopentag(tag, attrs) {
      const start = parser.startIndex;
      const end = parser.endIndex + 1;

      const highlighted =
        tag === "pre" &&
        (attrs.class === "language-json" ||
          attrs.class === "language-javascript");
      if (pre || highlighted || tag === "textarea") {
        if (markdown && attrs.id && idAttribute)
          edits.push({ kind: "remove", ...idAttribute });
      }
      if (pre) return;
      const level = levels.get(tag);
      if (
        attrs.id &&
        idAttribute &&
        !level &&
        !highlighted &&
        tag !== "textarea" &&
        !(tag === "p" && heading)
      )
        edits.push({ kind: "idAttribute", id: attrs.id, ...idAttribute });
      if (level) {
        heading = { start, level, id: attrs.id ?? "", text: "", inner: end };
      } else if (tag === "p" && heading && attrs.id) {
        heading.id = attrs.id;
        heading.inner = end;
      } else if (tag === "table") {
        if (!tables.inside) endProse(start);
        tables.open(start);
      } else if (highlighted) {
        // Older generators already wrapped the example in token spans.
        if (!tables.inside) endProse(start);
        pre = {
          start,
          text: "",
          language: attrs.class === "language-json" ? "json" : "javascript",
        };
      } else if (tag === "textarea") {
        if (!tables.inside) endProse(start);
        code = { start, inner: end };
      } else if (tag === "a" && attrs.href) {
        link = { start, href: attrs.href, text: "" };
      } else if (
        tag === "link" &&
        attrs.rel === "stylesheet" &&
        attrs.href?.includes("prism.css")
      ) {
        edits.push({
          kind: "remove",
          start,
          end: source.startsWith("</link>", end) ? end + 7 : end,
        });
      } else if (tag === "tr" || tag === "th" || tag === "td") {
        tables.openCell(tag, end, attrs.id ? edits.length - 1 : undefined);
      }
    },
    ontext(text) {
      if (pre) pre.text += text;
      if (heading) heading.text += text;
      if (link) link.text += text;
      tables.text(text);
      if (proseStart !== undefined && !link && !heading && text.trim())
        hasText = true;
    },
    onclosetag(tag, implied) {
      if (pre && tag !== "pre") return;
      const start = parser.startIndex;
      const end = implied ? start : parser.endIndex + 1;
      if (tag === "p" && heading) heading.innerEnd = start;
      else if (levels.has(tag)) closeHeading(start, end);
      else if (tag === "a") closeLink(end);
      else if (tag === "th" || tag === "td") tables.closeCell(start);
      else if (tag === "pre" && pre) {
        if (!markdown)
          edits.push({
            kind: "code",
            start: pre.start,
            end,
            source: pre.text,
            language: pre.language,
          });
        pre = undefined;
        if (!tables.inside) proseStart = end;
      } else if (tag === "textarea" && code) {
        edits.push({
          kind: "code",
          start: code.start,
          end,
          source: source.slice(code.inner, start),
        });
        code = undefined;
        if (!tables.inside) proseStart = end;
      } else if (tag === "table") {
        tables.close(end);
        if (!tables.inside) proseStart = end;
      } else if (tag === "body") endProse(start);
    },
    onattribute(name) {
      if (name === "id")
        idAttribute = {
          start: parser.startIndex - 1,
          end: parser.endIndex,
        };
      if (markdown && presentation.has(name))
        edits.push({
          kind: "remove",
          start: parser.startIndex - 1,
          end: parser.endIndex,
        });
    },
  });
  parser.end(source);
  endProse(source.length);
  const existingIds = new Set<string>();
  for (const edit of edits) if ("id" in edit) existingIds.add(edit.id);
  tables.addMissingAnchors(existingIds);
  return { ...doc, targets: assignAnchors(doc, file) };
}
