import type { ParsedDoc } from "./parse";

const entitySections = new Set([
  "Components",
  "Attributes",
  "Properties",
  "AI Goals",
]);

const queryCharacters = new Set("abcdefghijklmnopqrstuvwxyz0123456789_");

function isQueryName(name: string) {
  return (
    name.startsWith("query.") &&
    name
      .split(".")
      .every(
        (part) =>
          part.length > 0 &&
          [...part.toLowerCase()].every((c) => queryCharacters.has(c)),
      )
  );
}

export interface IndexGroup {
  title: string;
  entries: Map<string, string>;
}

type Row = {
  anchor?: number;
  attribute?: number;
};

interface OpenTable {
  section: string;
  start: number;
  depth: number;
  index: boolean;
  group?: IndexGroup;
  linkedRows?: ReadonlyMap<string, string>;
  header: boolean;
  // Present only until the row's first cell opens.
  row?: Row;
  cell?: Row & { start: number; text: string };
}

export class Tables {
  private firstTable = true;
  private readonly molang: boolean;
  private querySection = "";
  private section = "";
  private linkedRows?: ReadonlyMap<string, string>;
  private table?: OpenTable;
  private readonly rowTargets = new Map<string, number>();

  constructor(
    private readonly doc: ParsedDoc,
    private readonly file: string,
  ) {
    this.molang = file.toLowerCase() === "molang";
  }

  get inside() {
    return this.table !== undefined;
  }

  private get outer() {
    return this.table?.depth === 1 ? this.table : undefined;
  }

  // A section without a table must not borrow rows from the next section.
  heading(level: number, name: string) {
    if (this.inside || !name) return;
    if (this.molang && level === 1) this.querySection = name;
    this.linkedRows = this.doc.index.get(name)?.entries;
    if (level > 2) return;
    const entity =
      this.file === "Entities" && level === 2 && entitySections.has(name);
    this.section = entity ? name : "";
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
      header: false,
    };
    this.firstTable = false;
    this.section = "";
    this.linkedRows = undefined;
  }

  close(end: number) {
    if (!this.table || --this.table.depth) return;
    const { start, index } = this.table;
    this.table = undefined;
    if (index && this.doc.index.size) {
      const { edits } = this.doc;
      while (edits.length && edits[edits.length - 1].start >= start)
        edits.pop();
      edits.push({ kind: "remove", start, end });
    }
  }

  indexLink(href: string, text: string) {
    const table = this.outer;
    if (!table?.index || !href.startsWith("#") || href.length === 1) return;
    const label = text.trimStart();
    const title = label.startsWith("#") ? label.slice(1) : label;
    if (!title) return;
    const id = href.slice(1);
    // Older generators repeat the group header before every row.
    if (table.header || !table.group) {
      const key = table.header ? id : "";
      table.group = this.doc.index.get(key) ?? { title, entries: new Map() };
      this.doc.index.set(key, table.group);
    }
    if (!table.header) table.group.entries.set(id, title);
  }

  openCell(tag: string, end: number, attribute?: Row["attribute"]) {
    const table = this.outer;
    if (!table) return;
    if (tag === "tr") {
      table.row = attribute !== undefined ? { attribute } : { anchor: end - 1 };
      return;
    }
    if (tag === "th") table.header = true;
    else if (
      table.row &&
      (this.molang ||
        (!table.index && (table.section || table.linkedRows?.size)))
    )
      table.cell = { start: end, text: "", ...table.row };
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
    const { cell, section, linkedRows } = table;
    if (!cell) return;
    table.cell = undefined;
    const name = cell.text.trim();
    if (
      this.molang &&
      isQueryName(name) &&
      this.doc.source.slice(cell.start, end).trim() === name
    ) {
      // A query table may precede any index and contain links in its descriptions.
      table.index = false;
      if (cell.attribute !== undefined) {
        const attr = this.doc.edits[cell.attribute];
        if (attr.kind === "idAttribute" && attr.id === name)
          this.doc.edits[cell.attribute] = {
            kind: "remove",
            start: attr.start,
            end: attr.end,
          };
      }
      this.doc.edits.push({
        kind: "query",
        section: this.querySection,
        start: cell.start,
        end,
        name,
        id: name,
      });
      return;
    }
    const component =
      entitySections.has(section) && name.startsWith("minecraft:");
    if (component) {
      const ids = this.doc.sections.get(section) ?? new Set<string>();
      ids.add(name);
      this.doc.sections.set(section, ids);
    }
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
        this.doc.edits.push({
          kind: "idAttribute",
          id,
          start: offset,
          end: offset,
        });
    }
  }
}
