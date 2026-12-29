import type { SidebarStructure, SidebarStructureElement } from "../types";

export interface IndexLink extends SidebarStructureElement {
  header: boolean;
}

export interface SectionTable {
  section: string;
  ids: string[];
}

const componentSections = new Set(["Components", "Attributes", "Properties"]);

function tableGroup(section: string) {
  return componentSections.has(section) ? "Components" : section;
}

export function isEntitySection(section: string) {
  return section === "AI Goals" || componentSections.has(section);
}

// Some releases list the same section in both the index and a summary
// table. The index can also contain legacy IDs missing from the table.
export function buildSidebar(
  links: IndexLink[],
  tables: SectionTable[],
): SidebarStructure {
  // Sections with summary rows lead the sidebar under their own name.
  const sidebar: SidebarStructure = {};
  for (const id of ["Components", "AI Goals"]) {
    const elements = tables
      .filter(({ section }) => id === tableGroup(section))
      .flatMap(({ ids }) => ids.map((name) => ({ id: name, title: name })));
    if (elements.length) sidebar[id] = { header: { id, title: id }, elements };
  }

  // Index links join their section's table group, or form a "#" group.
  const tabled = new Set(Object.keys(sidebar));
  let group = "";
  for (const { header, id, title } of links) {
    if (header) group = tabled.has(id) ? id : "#" + id;
    const item = { id, title };
    sidebar[group] ??= { header: item, elements: [] };
    if (!header) sidebar[group].elements.push(item);
  }

  sidebar.Components?.elements.sort((a, b) => a.title.localeCompare(b.title));
  for (const entry of Object.values(sidebar)) {
    const unique = new Map<string, SidebarStructureElement>();
    for (const item of entry.elements)
      if (!unique.has(item.id)) unique.set(item.id, item);
    entry.elements = [...unique.values()];
  }
  return sidebar;
}
