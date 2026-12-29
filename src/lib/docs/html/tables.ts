import type { ParsedDoc } from "./parse";
import { isEntitySection, type IndexLink, type SectionTable } from "./sidebar";

const querySections = new Set([
  "List of Entity Queries",
  "List of Experimental Entity Queries",
]);

interface OpenTable extends SectionTable {
  start: number;
  depth: number;
  index: boolean;
  linkedRows?: ReadonlySet<string>;
  header: boolean;
  // Present only until the row's first cell opens.
  row?: { anchor?: number };
  cell?: { start: number; text: string; anchor?: number };
}

function groupLinks(links: IndexLink[]) {
  const groups = new Map<string, Set<string>>();
  let group: Set<string> | undefined;
  for (const { id, header } of links) {
    if (header) {
      group = groups.get(id) ?? new Set();
      groups.set(id, group);
    } else group?.add(id);
  }
  return groups;
}

export class Tables {
  private firstTable = true;
  private section = "";
  private linkedRows?: ReadonlySet<string>;
  private table?: OpenTable;
  private indexGroups?: ReadonlyMap<string, ReadonlySet<string>>;
  private readonly rowTargets = new Map<string, number>();

  constructor(
    private readonly doc: ParsedDoc,
    private readonly file: string,
  ) {}

  get inside() {
    return this.table !== undefined;
  }

  private get outer() {
    return this.table?.depth === 1 ? this.table : undefined;
  }

  // An empty section ends at the next peer heading, even without a table.
  heading(level: number, name: string) {
    if (this.inside || !name) return;
    this.linkedRows = this.indexGroups?.get(name);
    if (level > 2) return;
    const entity =
      this.file === "Entities" && level === 2 && isEntitySection(name);
    const query =
      this.file.toLowerCase() === "molang" &&
      level === 1 &&
      querySections.has(name);
    this.section = entity || query ? name : "";
  }

  open(start: number) {
    if (this.table) {
      this.table.depth++;
      return;
    }
    this.table = {
      start,
      depth: 1,
      index: this.firstTable && !this.section,
      section: this.section,
      linkedRows: this.linkedRows,
      ids: [],
      header: false,
    };
    this.firstTable = false;
    this.section = "";
    this.linkedRows = undefined;
  }

  close(end: number) {
    if (!this.table || --this.table.depth) return;
    const { start, index, section, ids } = this.table;
    this.table = undefined;
    if (index && this.doc.links.length) {
      this.doc.blocks.push({ kind: "remove", start, end });
      this.indexGroups = groupLinks(this.doc.links);
    }
    if (ids.length) this.doc.tables.push({ section, ids });
  }

  indexLink(href: string, text: string) {
    const table = this.outer;
    if (!table?.index || !href.startsWith("#") || href.length === 1) return;
    const label = text.trimStart();
    const title = label.startsWith("#") ? label.slice(1) : label;
    if (title)
      this.doc.links.push({ id: href.slice(1), title, header: table.header });
  }

  openCell(tag: string, end: number, id?: string) {
    const table = this.outer;
    if (!table) return;
    if (tag === "tr") {
      table.row = { anchor: id === undefined ? end - 1 : undefined };
      return;
    }
    if (tag === "th") table.header = true;
    else if (
      table.row &&
      !table.index &&
      (table.section || table.linkedRows?.size)
    )
      table.cell = { start: end, text: "", anchor: table.row.anchor };
    table.row = undefined;
  }

  text(value: string) {
    const cell = this.outer?.cell;
    if (cell) cell.text += value;
  }

  closeCell(end: number) {
    const table = this.outer;
    if (!table) return;
    table.header = false;
    const { cell, section, linkedRows, ids } = table;
    if (!cell) return;
    table.cell = undefined;
    const name = cell.text.trim();
    if (querySections.has(section) && name.startsWith("query.")) {
      this.doc.blocks.push({ kind: "query", start: cell.start, end, name });
      return;
    }
    const component = isEntitySection(section) && name.startsWith("minecraft:");
    if (component) ids.push(name);
    if (
      (component || linkedRows?.has(name)) &&
      cell.anchor !== undefined &&
      !this.rowTargets.has(name)
    )
      this.rowTargets.set(name, cell.anchor);
  }

  // A detail heading later in the document takes priority over a summary row.
  addMissingAnchors(existingIds: Set<string>) {
    for (const [id, offset] of this.rowTargets) {
      if (!existingIds.has(id))
        this.doc.blocks.push({
          kind: "rowAnchor",
          id,
          start: offset,
          end: offset,
        });
    }
  }
}
