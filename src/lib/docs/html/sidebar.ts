import type { SidebarStructure, SidebarStructureElement } from "../types";
import type { parseDocument } from "./parse";

interface Link extends SidebarStructureElement {
  start: number;
  header: boolean;
}

export function buildSidebar({
  index,
  sections,
  targets: { groups, owners },
}: ReturnType<typeof parseDocument>): SidebarStructure {
  const links = new Map<string, Link>();

  function add(
    target: { id: string; start: number },
    title: string,
    header: boolean,
  ) {
    const { id, start } = target;
    if (!links.has(id)) links.set(id, { id, title, start, header });
  }

  for (const [id, { title, entries }] of index) {
    const headers = groups.get(id) ?? [];
    const header = headers.find((t) => !owners.has(t)) ?? headers[0];
    if (header) add(header, title, true);
    const start = header?.start ?? -1;
    const end = headers.find((t) => t.start > start)?.start ?? Infinity;
    // Keep sibling sections together at the top level if one has a list of its own.
    const expand = [...entries.keys()].some((name) => sections.has(name));
    for (const [name, label] of entries) {
      const targets = groups.get(name) ?? [];
      const children = targets.filter(
        (t) => owners.get(t) === id && t.start > start && t.start < end,
      );
      if (children.length) {
        for (const child of children) add(child, label, expand);
      } else {
        const target = targets.find((t) => t.start > start && !links.has(t.id));
        if (target) add(target, label, expand);
      }
    }
  }

  for (const [section, ids] of sections) {
    const header = groups.get(section)?.[0];
    if (header) add(header, section, true);
    for (const name of ids) {
      for (const target of groups.get(name) ?? []) add(target, name, false);
    }
  }

  const sidebar: SidebarStructure = [];
  for (const { id, title, header } of [...links.values()].sort(
    (a, b) => a.start - b.start,
  )) {
    const group = sidebar.at(-1);
    const item = { id, title };
    if (header || !group) sidebar.push({ header: item, elements: [] });
    else group.elements.push(item);
  }
  return sidebar;
}
