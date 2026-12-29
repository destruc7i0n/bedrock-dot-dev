import { getVersionParts } from "../../versions/helpers";
import type { DocIdentity } from "../types";
import { highlightCode } from "./highlight";
import type { Block, ParsedDoc } from "./parse";

export type Format = "display" | "markdown";

function anchoredHeading(level: number, id: string, content: string) {
  return [
    `<h${level} class="anchored-heading">`,
    `<a aria-hidden="true" tabindex="-1" class="anchor" id="${Bun.escapeHTML(id)}"></a>`,
    content.trim(),
    `<a href="#${encodeURIComponent(id)}" tabindex="-1" class="hash-link" aria-label="Anchor" aria-hidden="true" data-astro-reload>#</a>`,
    `</h${level}>`,
  ].join("");
}

function highlightFence(text: string) {
  const first = text.indexOf("```"),
    last = text.lastIndexOf("```");
  if (first === last) return text;
  let code = text.slice(first + 3, last);
  for (const br of ["</br>", "<br>", "<br />", "<br/>"])
    code = code.replaceAll(br, "\n");
  code = code
    .split("\n")
    .filter((line) => !line.startsWith("-") || line.replaceAll("-", "") !== "")
    .join("\n");
  return (
    text.slice(0, first) + highlightCode(code, "json") + text.slice(last + 3)
  );
}

// MoLang examples use angle brackets for parameters inside backticks.
// Keep comparison operators intact, including in the same expression.
function showParameters(example: string) {
  const parts = example.split("<");
  for (let i = 1; i < parts.length; i++) {
    const close = parts[i].indexOf(">");
    const name = parts[i].slice(0, close);
    const placeholder =
      close > 0 &&
      name.trim() === name &&
      [...name].every(
        (c) =>
          (c >= "a" && c <= "z") ||
          (c >= "A" && c <= "Z") ||
          (c >= "0" && c <= "9") ||
          c === "_" ||
          c === " ",
      );
    parts[i] = placeholder ? name + parts[i].slice(close + 1) : "<" + parts[i];
  }
  return parts.join("");
}

function paragraph(content: string, file: string) {
  const trimmed = content.trim();
  if (!trimmed || trimmed.startsWith("<p>") || trimmed.startsWith("<div"))
    return content;
  let inner = trimmed;
  if (file.toLowerCase() === "molang") {
    const parts = trimmed.split("`");
    for (let i = 1; i < parts.length - 1; i += 2) {
      parts[i] = showParameters(parts[i]);
    }
    inner = parts.join("`");
  }
  return content.replace(trimmed, () => `<p>${inner}</p>`);
}

export function renderDocument(
  parsed: ParsedDoc,
  doc: DocIdentity,
  format: Format,
) {
  const { source, blocks, omissions } = parsed;
  const wrap = getVersionParts(doc.minor)[1] >= 16;
  const language =
    doc.file === "Scripting" || doc.file === "UI" ? "javascript" : "json";
  let omission = 0;
  function copy(start: number, end: number) {
    let text = "";
    while (omission < omissions.length && omissions[omission].start < end) {
      const range = omissions[omission++];
      if (range.start < start) continue;
      text += source.slice(start, range.start);
      start = range.end;
    }
    return text + source.slice(start, end);
  }

  function render(block: Block) {
    switch (block.kind) {
      case "remove":
        return "";
      case "rowAnchor":
        return ` id="${Bun.escapeHTML(block.id)}"`;
      case "heading":
        return anchoredHeading(block.level, block.id, block.content);
      case "query": {
        const name = Bun.escapeHTML(block.name);
        return format === "markdown"
          ? `<h4><p id="${name}">${name}</p></h4>`
          : anchoredHeading(4, block.name, name);
      }
      case "code":
        return format === "markdown"
          ? "\n\n```json\n" + block.source.trim() + "\n```\n\n"
          : highlightCode(block.source, block.language ?? language);
      case "prose": {
        const text = copy(block.start, block.end);
        return wrap ? paragraph(text, doc.file) : text;
      }
      case "fence": {
        const text = copy(block.start, block.end);
        return format === "markdown" ? text : highlightFence(text);
      }
    }
  }
  // The generator's index can contain other elements. Removing the index
  // takes precedence over edits inside it.
  const edits = blocks.toSorted((a, b) => a.start - b.start || b.end - a.end);
  const output: string[] = [];
  let cursor = 0;
  for (const block of edits) {
    if (block.start < cursor) continue;
    output.push(copy(cursor, block.start), render(block));
    cursor = block.end;
  }
  output.push(copy(cursor, source.length));
  return output.join("");
}
