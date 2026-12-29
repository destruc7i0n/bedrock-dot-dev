import { Parser } from "htmlparser2";

import type { Heading } from "../types";
import type { CodeLanguage } from "./highlight";
import type { IndexLink, SectionTable } from "./sidebar";
import { Tables } from "./tables";

type Range = { start: number; end: number };
// A source range to replace. Headings and prose can contain further edits.
export type Edit = Range &
  (
    | { kind: "heading"; level: number; id: string; content: Range }
    | { kind: "code"; source: string; language?: CodeLanguage }
    | { kind: "query"; name: string }
    | { kind: "rowAnchor"; id: string }
    | { kind: "remove" | "prose" }
  );

export interface ParsedDoc {
  source: string;
  headings: Heading[];
  links: IndexLink[];
  tables: SectionTable[];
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
export function parseDocument(
  source: string,
  file: string,
  markdown = false,
): ParsedDoc {
  const doc: ParsedDoc = {
    source,
    headings: [],
    links: [],
    tables: [],
    edits: [],
  };
  const { edits } = doc;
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
  const existingIds = new Set<string>();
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
    if (id)
      edits.push({
        kind: "heading",
        start: heading.start,
        end,
        level,
        id,
        content: { start: inner, end: innerEnd },
      });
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
      if (attrs.id) existingIds.add(attrs.id);
      const level = levels.get(tag);
      if (level) {
        heading = { start, level, id: attrs.id ?? "", text: "", inner: end };
      } else if (tag === "p" && heading && attrs.id) {
        heading.id = attrs.id;
        heading.inner = end;
      } else if (tag === "table") {
        if (!tables.inside) endProse(start);
        tables.open(start);
      } else if (
        !markdown &&
        tag === "pre" &&
        (attrs.class === "language-json" ||
          attrs.class === "language-javascript")
      ) {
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
        tables.openCell(tag, end, attrs.id);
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
      const start = parser.startIndex;
      const end = implied ? start : parser.endIndex + 1;
      if (tag === "p" && heading) heading.innerEnd = start;
      else if (levels.has(tag)) closeHeading(start, end);
      else if (tag === "a") closeLink(end);
      else if (tag === "th" || tag === "td") tables.closeCell(start);
      else if (tag === "pre" && pre) {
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
    onattribute: markdown
      ? (name) => {
          if (presentation.has(name))
            edits.push({
              kind: "remove",
              start: parser.startIndex - 1,
              end: parser.endIndex,
            });
        }
      : undefined,
  });
  parser.end(source);
  endProse(source.length);
  if (!markdown) tables.addMissingAnchors(existingIds);
  return doc;
}
