import type { ParsedDoc } from "../html/parse";
import type { SidebarStructure } from "../types";
import { ModuleError } from "./input";
import {
  isPageName,
  visit,
  type ModuleDocument,
  type ModuleNode,
} from "./model";
import { checkOutput, collapse, sidebarLinks } from "./output";

// The sidebar replaces the generated index. Nothing else may come between the
// introduction and the article, because neither output would show it.
function checkIndex(
  { source, edits }: ParsedDoc,
  heading: { start: number; end: number },
  end: number,
) {
  const table = edits.find(
    (edit) =>
      edit.kind === "remove" &&
      edit.start >= heading.end &&
      edit.end <= end &&
      source.startsWith("<table", edit.start),
  );
  if (!table) throw new ModuleError("missing index table");
  const title = source.slice(heading.start, heading.end);
  const links = source
    .slice(table.start, table.end)
    .replace(/<a href="#[^"]*">[^<]*<\/a>/g, "")
    .replace(/<\/?(?:table|tr|th|td)(?: border="1")?>/g, "");
  const rest = (
    source.slice(heading.end, table.start) + source.slice(table.end, end)
  ).replace(/<a href="#Index">Back to top<\/a>|<\/?br ?\/? ?>/g, "");
  const extra = (links + rest).trim();
  if (extra || title.replace(/<\/?(?:h2|p)(?: id="Index")?>/g, "") !== "Index")
    throw new ModuleError(
      "unexpected content around the index: " + (extra || title).slice(0, 80),
    );
}

function checkIntroduction(
  source: string,
  { page, generatedTitle, notices }: ModuleDocument,
) {
  const [, name] = /^(.+) DOCUMENTATION$/.exec(generatedTitle) ?? [];
  if (generatedTitle && !isPageName(name, page.name))
    throw new ModuleError("hidden title " + generatedTitle);
  const text = source.replace(/<\/?(?:h1|br) ?\/?>/g, " ");
  if (collapse(text) !== collapse([generatedTitle, ...notices].join(" ")))
    throw new ModuleError("changed introduction");
}

function checkTargets(page: ModuleNode, ids: ReadonlyMap<ModuleNode, string>) {
  const outline = new Set<ModuleNode>();
  visit(page, (node) => outline.add(node));
  for (const [node, id] of ids)
    if (node.id !== id || !outline.has(node))
      throw new ModuleError("wrong target for " + node.name);
}

export interface ArchivedPage {
  parsed: ParsedDoc;
  index: { start: number; end: number };
  article: { start: number };
  sidebar: SidebarStructure;
}

export function assertCoverage(
  { parsed, index, article, sidebar }: ArchivedPage,
  model: ModuleDocument,
  ids: ReadonlyMap<ModuleNode, string>,
  html: string,
  markdown?: string,
) {
  checkIntroduction(parsed.source.slice(0, index.start), model);
  checkIndex(parsed, index, article.start);
  checkTargets(model.page, ids);

  const links = sidebarLinks(model.sidebar);
  let next = 0;
  for (const { id, title } of sidebarLinks(sidebar)) {
    while (next < links.length && links[next].id !== id) next++;
    if (links[next++]?.title !== title)
      throw new ModuleError("missing sidebar link " + id);
  }

  checkOutput(model, html, false);
  if (markdown !== undefined) checkOutput(model, markdown, true);
}
