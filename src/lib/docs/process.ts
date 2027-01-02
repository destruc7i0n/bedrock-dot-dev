import { parseDocument as parseFragment } from "htmlparser2";

import { parseDocument, type ParsedDoc } from "./html/parse";
import { renderDocument, type Format } from "./html/render";
import { buildSidebar } from "./html/sidebar";
import { getTitle } from "./html/title";
import { matchArchive } from "./modules/archive";
import { readComponentData } from "./modules/component-data";
import { componentSections } from "./modules/components";
import { assertCoverage } from "./modules/coverage";
import { enrichModule } from "./modules/enrich";
import { ModuleError, readModule } from "./modules/input";
import { renderModuleMarkdown } from "./modules/markdown";
import { createModel, createOutline } from "./modules/model";
import { renderModuleHtml } from "./modules/render";
import { isComponentPage } from "./paths";
import { collapse } from "./text";
import type { DocIdentity, DocInput, ProcessedDoc } from "./types";

function getPage(parsed: ReturnType<typeof parseDocument>, doc: DocIdentity) {
  const [title, ...headings] = parsed.headings;
  return {
    ...doc,
    sidebar: buildSidebar(parsed),
    title: getTitle(title?.title ?? ""),
    headings,
  };
}

export function processDoc(
  html: string,
  doc: DocIdentity,
  format: Format = "display",
): ProcessedDoc & { html: string } {
  const parsed = parseDocument(html, doc.file, format === "markdown");
  return { ...getPage(parsed, doc), html: renderDocument(parsed, doc, format) };
}

function getNotices({ source, edits }: ParsedDoc, end: number) {
  const notices: string[] = [];
  for (const edit of edits) {
    if (edit.kind !== "prose" || edit.end > end) continue;
    const fragment = parseFragment(source.slice(edit.start, edit.end));
    let line = "";
    for (const child of fragment.children) {
      if (child.type === "text") line += child.data;
      else if (
        child.type === "tag" &&
        child.name === "br" &&
        !Object.keys(child.attribs).length
      ) {
        if (line.trim()) notices.push(line.trim());
        line = "";
      } else throw new ModuleError("unsupported introduction");
    }
    if (line.trim()) notices.push(line.trim());
  }
  return notices;
}

function processModule(
  html: string,
  module: string,
  doc: DocIdentity,
  withMarkdown: boolean,
  metadata?: DocInput["metadata"],
): ProcessedDoc {
  const parsed = parseDocument(html, doc.file);
  const page = getPage(parsed, doc);
  const targets = parsed.edits.filter((edit) => "id" in edit);
  const [index, title] = targets
    .filter(({ kind }) => kind === "heading")
    .sort((a, b) => a.start - b.start);
  if (index?.id !== "Index" || !title)
    throw new ModuleError("missing index or title");

  const { file } = doc;
  const outline = createOutline(file, readModule(module, doc));
  const ids = matchArchive(parsed, title.start, outline.roots);
  const model = createModel(outline, {
    supplements:
      metadata && isComponentPage(file)
        ? componentSections(
            outline.page,
            { ...doc, file },
            readComponentData(metadata),
          )
        : [],
    title: collapse(parsed.headings[0]?.title ?? ""),
    notices: getNotices(parsed, index.start),
    sidebar: page.sidebar,
    ids,
    rowHeadings: new Set(
      targets.filter(({ kind }) => kind === "query").map(({ id }) => id),
    ),
    reserved: targets.map(({ id }) => id),
  });
  if (metadata?.blocks) enrichModule(model.page, metadata.blocks);
  const markdown = withMarkdown ? renderModuleMarkdown(model) : undefined;
  const archive = { parsed, index, title, sidebar: page.sidebar };
  assertCoverage(archive, model, ids, renderModuleHtml(model), markdown);
  const { notices, sidebar } = model;
  return { ...page, module: { page: model.page, notices }, markdown, sidebar };
}

const getReason = (error: unknown) =>
  error instanceof ModuleError ? error.message : `unexpected ${error}`;

// Optional data must never cost a page its module. Any other problem fails the
// second attempt too.
function processWithMetadata(
  { html, module = "", metadata }: DocInput,
  doc: DocIdentity,
  withMarkdown: boolean,
): ProcessedDoc {
  if (metadata === undefined)
    return processModule(html, module, doc, withMarkdown);
  try {
    return processModule(html, module, doc, withMarkdown, metadata);
  } catch (error) {
    const page = processModule(html, module, doc, withMarkdown);
    return { ...page, fallbackReason: "without metadata, " + getReason(error) };
  }
}

export function prepareDoc(
  input: DocInput,
  doc: DocIdentity,
  withMarkdown: boolean,
): ProcessedDoc {
  let { fallbackReason } = input;
  if (input.module !== undefined) {
    try {
      return processWithMetadata(input, doc, withMarkdown);
    } catch (error) {
      fallbackReason = getReason(error);
    }
  }
  return {
    ...processDoc(input.html, doc),
    ...(withMarkdown && {
      markdown: processDoc(input.html, doc, "markdown").html,
    }),
    ...(fallbackReason !== undefined && { fallbackReason }),
  };
}
