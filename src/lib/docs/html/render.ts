import { getVersionParts } from "../../versions/helpers";
import { highlightCode } from "../highlight";
import type { DocIdentity } from "../types";
import type { Edit, ParsedDoc } from "./parse";

export type Format = "display" | "markdown";

const fencedDocs = new Set(["Schemas", "Texture Sets", "Fogs"]);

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
  const { source } = parsed;
  const markdown = format === "markdown";
  const wrap = getVersionParts(doc.minor)[1] >= 16;
  const language =
    doc.file === "Scripting" || doc.file === "UI" ? "javascript" : "json";
  // Containing edits come before the edits inside them.
  const edits = parsed.edits.toSorted(
    (a, b) => a.start - b.start || b.end - a.end,
  );
  // Nested calls share this cursor and consume edits in source order.
  let next = 0;

  function render(start: number, end: number) {
    let html = "";
    while (next < edits.length && edits[next].start < end) {
      const edit = edits[next++];
      // Already covered by an earlier replacement.
      if (edit.start < start) continue;
      html += source.slice(start, edit.start) + replace(edit);
      start = edit.end;
    }
    return html + source.slice(start, end);
  }

  function heading(level: number, id: string, content: string) {
    const link = markdown
      ? ""
      : `<a href="#${encodeURIComponent(id)}" class="hash-link" tabindex="-1" aria-hidden="true" data-astro-reload>#</a>`;
    return `<h${level} id="${Bun.escapeHTML(id)}">${content.trim()}${link}</h${level}>`;
  }

  function replace(edit: Edit) {
    switch (edit.kind) {
      case "remove":
        return "";
      case "idAttribute":
        return ` id="${Bun.escapeHTML(edit.id)}"`;
      case "heading": {
        const { start, end } = edit.content;
        return heading(edit.level, edit.id, render(start, end));
      }
      case "query":
        return heading(4, edit.id, Bun.escapeHTML(edit.name));
      case "code":
        return markdown
          ? "\n\n```json\n" + edit.source.trim() + "\n```\n\n"
          : highlightCode(edit.source, edit.language ?? language);
      case "prose": {
        const text = render(edit.start, edit.end);
        if (fencedDocs.has(doc.file) && text.includes("```"))
          return markdown ? text : highlightFence(text);
        return wrap ? paragraph(text, doc.file) : text;
      }
    }
  }

  return render(0, source.length);
}
