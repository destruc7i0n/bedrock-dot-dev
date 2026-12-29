import { parseDocument } from "./html/parse";
import { renderDocument, type Format } from "./html/render";
import { buildSidebar } from "./html/sidebar";
import { getTitle } from "./html/title";
import type { DocIdentity, ProcessedDoc } from "./types";

export function processDoc(
  source: string,
  doc: DocIdentity,
  format: Format = "display",
): ProcessedDoc {
  const parsed = parseDocument(source, doc.file, format === "markdown");
  const [title, ...headings] = parsed.headings;
  return {
    ...doc,
    html: renderDocument(parsed, doc, format),
    sidebar: buildSidebar(parsed.links, parsed.tables),
    title: getTitle(title?.title ?? ""),
    headings,
  };
}
