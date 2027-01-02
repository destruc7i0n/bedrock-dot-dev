import { DomUtils, parseDocument, Parser } from "htmlparser2";

import type { ParsedDoc } from "../html/parse";
import { collapse } from "../text";
import type { SidebarStructure } from "../types";
import { ModuleError } from "./input";
import { isPageName, visit, type ModuleModel, type ModuleNode } from "./model";
import { checkOutput, sidebarLinks } from "./output";

// The sidebar replaces the generated index. Nothing else may come between the
// introduction and the title, because neither output would show it.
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
  function unexpected(detail: string): never {
    throw new ModuleError(
      "unexpected content around the index: " + detail.slice(0, 80),
    );
  }
  const title = parseDocument(source.slice(heading.start, heading.end));
  if (
    DomUtils.textContent(title) !== "Index" ||
    DomUtils.existsOne(
      (el) =>
        !["h2", "p"].includes(el.name) ||
        Object.keys(el.attribs).some(
          (key) => key !== "id" || el.attribs.id !== "Index",
        ),
      title.children,
    )
  )
    unexpected(source.slice(heading.start, heading.end));

  function checkFragment(fragment: string, inTable: boolean) {
    let inLink = false;
    new Parser({
      onopentag(name, attrs) {
        if (
          name === "a" &&
          attrs.href?.startsWith("#") &&
          Object.keys(attrs).length === 1
        ) {
          if (!inTable && attrs.href !== "#Index") unexpected(attrs.href);
          inLink = true;
          return;
        }
        if (inLink) unexpected(name);
        if (
          inTable &&
          ["table", "tr", "td", "th"].includes(name) &&
          Object.keys(attrs).every(
            (key) => key === "border" && attrs.border === "1",
          )
        )
          return;
        if (!inTable && name === "br" && !Object.keys(attrs).length) return;
        unexpected(name);
      },
      ontext(text) {
        if (inLink ? !inTable && text !== "Back to top" : text.trim())
          unexpected(text);
      },
      onclosetag(name) {
        if (name === "a") inLink = false;
      },
      oncomment: unexpected,
    }).end(fragment);
  }
  checkFragment(source.slice(table.start, table.end), true);
  checkFragment(
    source.slice(heading.end, table.start) + source.slice(table.end, end),
    false,
  );
}

function checkIntroduction(
  source: string,
  { page, generatedTitle, notices }: ModuleModel,
) {
  const suffix = " DOCUMENTATION";
  const name = generatedTitle.slice(0, -suffix.length);
  if (
    generatedTitle &&
    (!generatedTitle.endsWith(suffix) || !isPageName(name, page.name))
  )
    throw new ModuleError("hidden title " + generatedTitle);
  function reject(): never {
    throw new ModuleError("changed introduction");
  }
  let text = "";
  new Parser(
    {
      onopentag(tag, attrs) {
        if ((tag !== "h1" && tag !== "br") || Object.keys(attrs).length)
          reject();
        text += " ";
      },
      ontext(value) {
        text += value;
      },
      onclosetag() {
        text += " ";
      },
      oncomment: reject,
      onprocessinginstruction: reject,
    },
    { decodeEntities: false },
  ).end(source);
  if (collapse(text) !== collapse([generatedTitle, ...notices].join(" ")))
    reject();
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
  title: { start: number };
  sidebar: SidebarStructure;
}

export function assertCoverage(
  { parsed, index, title, sidebar }: ArchivedPage,
  model: ModuleModel,
  ids: ReadonlyMap<ModuleNode, string>,
  html: string,
  markdown?: string,
) {
  checkIntroduction(parsed.source.slice(0, index.start), model);
  checkIndex(parsed, index, title.start);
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
