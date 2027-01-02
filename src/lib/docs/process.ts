import { DomUtils, parseDocument as parseFragment } from "htmlparser2";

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
  return edits
    .filter((edit) => edit.kind === "prose" && edit.end <= end)
    .flatMap((edit) =>
      source.slice(edit.start, edit.end).split(/<\/?br\s*\/?>/),
    )
    .map((line) => {
      const { children } = parseFragment(line);
      if (children.some((child) => child.type !== "text"))
        throw new ModuleError("unsupported introduction");
      return DomUtils.textContent(children).trim();
    })
    .filter(Boolean);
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
  const [index, article] = targets
    .filter(({ kind }) => kind === "heading")
    .sort((a, b) => a.start - b.start);
  if (index?.id !== "Index" || !article)
    throw new ModuleError("missing index or article");

  const outline = createOutline(doc.file, readModule(module, doc));
  const ids = matchArchive(parsed, article.start, outline.roots);
  const model = createModel(outline, {
    supplements:
      metadata && isComponentPage(doc.file)
        ? componentSections(outline.page, doc, readComponentData(metadata))
        : [],
    title: (parsed.headings[0]?.title ?? "").replace(/\s+/g, " "),
    notices: getNotices(parsed, index.start),
    sidebar: page.sidebar,
    ids,
    rowHeadings: new Set(
      targets.filter(({ kind }) => kind === "query").map(({ id }) => id),
    ),
    reserved: targets.map(({ id }) => id),
  });
  if (metadata?.[0] && !isComponentPage(doc.file))
    enrichModule(model.page, metadata[0]);
  const markdown = withMarkdown ? renderModuleMarkdown(model) : undefined;
  const archive = { parsed, index, article, sidebar: page.sidebar };
  assertCoverage(archive, model, ids, renderModuleHtml(model), markdown);
  const { notices, sidebar } = model;
  return { ...page, article: { page: model.page, notices }, markdown, sidebar };
}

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
    const reason = error instanceof ModuleError ? error.message : error;
    console.warn(`Skipping metadata for ${doc.minor} ${doc.file}:`, reason);
    return page;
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
      fallbackReason =
        error instanceof ModuleError ? error.message : `unexpected ${error}`;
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
