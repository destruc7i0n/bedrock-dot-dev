import {
  columnLabel,
  descriptionParts,
  getChildLevel,
  inlineParts,
  type ModuleColumn,
  type ModuleDocument,
  type ModuleNode,
  type TextPart,
} from "./model";

const fragment = (id: string) =>
  `#${encodeURIComponent(id).replaceAll("(", "%28").replaceAll(")", "%29")}`;

const singleLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ").trim();

function ticks(value: string, minimum: number) {
  let mark = "`".repeat(minimum);
  while (value.includes(mark)) mark += "`";
  return mark;
}

function codeSpan(value: string) {
  if (!value.trim()) return value;
  const mark = ticks(value, 1);
  // Markdown removes one space from each end if both ends have one.
  const pad = /^`|`$|^ .* $/.test(value) ? " " : "";
  return mark + pad + value + pad + mark;
}

function fence(value: string, language = "") {
  const mark = ticks(value, 3);
  return `${mark}${language}\n${value}\n${mark}`;
}

function write(parts: TextPart[]) {
  const join = (escape: (text: string) => string) =>
    parts
      .map(({ kind, text }) =>
        kind === "code" ? codeSpan(text) : escape(text),
      )
      .join("");
  const raw = join((text) => text);
  const escaped = join((text) =>
    text.replace(/https?:\/\/[^\s<>`|*[\]\\]+|[\\`*_~[\]<&]/gi, (match) =>
      match.length > 1 ? match : "\\" + match,
    ),
  );
  // Escape only if Markdown would read the text as syntax, so the raw file stays
  // easy to search. In a list item, that includes task boxes.
  const isLiteral =
    Bun.markdown.html("- " + raw) === Bun.markdown.html("- " + escaped);
  return isLiteral ? raw : escaped;
}

const inline = (text: string) => write(inlineParts(singleLine(text)));

function escapeStart(line: string) {
  const isBullet = /^- +[^\s-]/.test(line);
  if (!line || isBullet || Bun.markdown.html(line).startsWith("<p>"))
    return line;
  return line.replace(/^\d*/, "$&\\");
}

const paragraph = (text: string) => escapeStart(inline(text));

function factLine({ facts = [] }: ModuleNode) {
  return facts
    .map(({ label, values, target }) => {
      const text = write([{ kind: "text", text: singleLine(label) }]);
      const name =
        target === undefined ? text : `[${text}](${fragment(target)})`;
      const list = values.map((value) => codeSpan(singleLine(value)));
      return list.length ? `${name}: ${list.join(", ")}` : name;
    })
    .join(" · ");
}

function anchor(id: string | undefined) {
  if (!id) return "";
  return `<a id="${Bun.escapeHTML(id).replaceAll("|", "&#124;")}"></a>`;
}

function proseLines(node: ModuleNode) {
  return descriptionParts(node.description ?? []).filter(
    (part) => part.kind === "code" || part.text.trim(),
  );
}

function fitsTable(node: ModuleNode, columns: ModuleColumn[]) {
  const prose = proseLines(node);
  const values = [
    node.name,
    node.type,
    node.default,
    ...prose.map((p) => p.text),
    factLine(node),
  ];
  return (
    // Parsers disagree on whether this pipe ends the cell.
    !values.some((value) => value?.includes("\\|")) &&
    !node.nodes?.length &&
    !node.examples?.length &&
    !node.description_title &&
    !node.nodes_title &&
    !node.examples_title &&
    prose.length <= 1 &&
    prose.every((part) => part.kind === "text") &&
    (["name", "type", "default"] as const).every(
      (key) => !node[key] || columns.some((column) => column.key === key),
    ) &&
    ((!prose.length && !node.facts?.length) ||
      columns.some((column) => column.key === "description"))
  );
}

function table(rows: ModuleNode[], columns: ModuleColumn[]) {
  const line = (cells: string[]) =>
    `| ${cells.map((cell) => cell.replaceAll("|", "\\|")).join(" | ")} |`;
  return [
    line(columns.map(({ label }) => inline(label))),
    `|${" --- |".repeat(columns.length)}`,
    ...rows.map((row) =>
      line(
        columns.map(({ key }, i) => {
          const target = i === 0 ? anchor(row.id) : "";
          if (key === "description")
            return (
              target +
              [...proseLines(row).map((p) => inline(p.text)), factLine(row)]
                .filter(Boolean)
                .join("<br>")
            );
          if (key === "name") return target + inline(row.name ?? "");
          return target + codeSpan(singleLine(row[key] ?? ""));
        }),
      ),
    ),
  ].join("\n");
}

interface Owner {
  path: string[];
  level: number;
}

export function renderModuleMarkdown({
  page,
  notices,
}: ModuleDocument): string {
  const blocks: string[] = [];
  function add(block: string) {
    if (block) blocks.push(block);
  }

  function heading(owner: Owner, name: string, node: ModuleNode = {}): Owner {
    const level = node.level ?? getChildLevel(owner.level);
    const path = [...owner.path, name];
    const text = (level === owner.level ? path : [name])
      .map(inline)
      .join(" > ")
      .replace(/(^|\s)(#+)$/, "$1\\$2");
    add(`${"#".repeat(level)} ${anchor(node.id)}${text}`);
    return { path, level };
  }

  function caption(text: string | undefined) {
    if (text?.trim()) add(`**${inline(text)}**`);
  }

  function metadata(node: ModuleNode, columns: ModuleColumn[] = []) {
    const values = (["type", "default"] as const).flatMap((key) => {
      const value =
        key === "default" ? (node.default ?? node.fieldDefault) : node.type;
      if (value === undefined || (key === "type" && !value)) return [];
      const label = columnLabel(columns, key);
      const target = key === "type" && node.typeTarget?.id;
      const code = codeSpan(singleLine(value));
      const text = target ? `[${code}](${fragment(target)})` : code;
      return `${inline(label)}: ${text}`.trimEnd();
    });
    add(escapeStart(values.join(" · ")));
  }

  function section(node: ModuleNode, parent: Owner, columns?: ModuleColumn[]) {
    const name = singleLine(node.name ?? "") || "(unnamed)";
    const owner = heading(parent, name, node);
    metadata(node, columns);
    content(node, owner);
  }

  function content(node: ModuleNode, owner: Owner): boolean {
    caption(node.description_title);
    for (const part of descriptionParts(node.description ?? []))
      add(part.kind === "code" ? fence(part.text) : paragraph(part.text));
    add(escapeStart(factLine(node)));
    caption(node.nodes_title);

    const divided = children(node, owner);
    const examples = node.examples ?? [];
    const title = node.examples_title?.trim();
    // Without a heading, these examples would appear to belong to the last
    // child.
    const resume = divided && (examples.length > 0 || !!title);
    if (resume) heading(owner, title || "Examples");
    else caption(title);
    for (const example of examples) {
      const { name, text } = example;
      add(paragraph(name ?? ""));
      add(escapeStart(factLine(example)));
      const value = text.join("\n");
      add(fence(value, /^\s*[{["]/.test(value) ? "json" : ""));
    }
    return divided && !resume;
  }

  function children(node: ModuleNode, owner: Owner): boolean {
    const { nodes = [], layout, columns = [] } = node;
    if (!nodes.length) return false;
    if (layout) {
      if (layout === "table" && nodes.every((row) => fitsTable(row, columns))) {
        add(table(nodes, columns));
        return false;
      }
      if (columns.length)
        add(`Columns: ${columns.map(({ label }) => inline(label)).join(", ")}`);
      for (const child of nodes) section(child, owner, columns);
      return true;
    }
    let divided = false;
    for (const child of nodes) {
      if (child.name?.trim()) {
        section(child, owner);
        divided = true;
        continue;
      }
      if (divided) heading(owner, `${owner.path.at(-1) ?? title} (continued)`);
      add(anchor(child.id));
      metadata(child);
      divided = content(child, owner);
    }
    return divided;
  }

  const title = singleLine(page.name ?? "");
  add(`# ${anchor("Index")}${anchor(page.id)}${inline(title)}`);
  for (const notice of notices) add(paragraph(notice));
  metadata(page);
  content(page, { path: [], level: 1 });
  return blocks.join("\n\n") + "\n";
}
