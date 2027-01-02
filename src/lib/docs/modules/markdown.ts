import {
  columnLabel,
  descriptionParts,
  getChildLevel,
  inlineParts,
  markdownFacts,
  namedType,
  shortName,
  showsColumns,
  type ModuleColumn,
  type ModuleModel,
  type ModuleNode,
  type TextPart,
} from "./model";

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
  const pad =
    value.startsWith("`") ||
    value.endsWith("`") ||
    (value.startsWith(" ") && value.endsWith(" "))
      ? " "
      : "";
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
const literal = (text: string) =>
  write([{ kind: "text", text: singleLine(text) }]);

function escapeStart(line: string) {
  const isBullet = /^- +[^\s-]/.test(line);
  if (!line || isBullet || Bun.markdown.html(line).startsWith("<p>"))
    return line;
  return line.replace(/^\d*/, "$&\\");
}

const paragraph = (text: string) => escapeStart(inline(text));

function factItems(node: ModuleNode, separator = ": ") {
  return markdownFacts(node).map(({ label, values, limit }) => {
    const text = limit ? inline(label) : literal(label);
    const list = values.map((value) => codeSpan(singleLine(value)));
    return list.length ? `${text}${separator}${list.join(", ")}` : text;
  });
}

function choiceItems({ choices = [] }: ModuleNode) {
  return choices.map((choice) => {
    const name = literal(choice.name ?? "");
    const details = factItems(choice, " ").join(", ");
    return details ? `${name}: ${details}` : name;
  });
}

function typeText(node: ModuleNode) {
  const type = codeSpan(singleLine(node.type ?? ""));
  const name = namedType(node);
  return name ? `${codeSpan(name)} (${type})` : type;
}

const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n");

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
    ...factItems(node),
  ];
  return (
    // Parsers disagree on whether this pipe ends the cell.
    !values.some((value) => value?.includes("\\|")) &&
    !node.nodes?.length &&
    !node.choices?.length &&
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
        columns.map(({ key }) => {
          if (key === "description")
            return [
              ...proseLines(row).map((p) => inline(p.text)),
              ...factItems(row),
            ].join("<br>");
          if (key === "name") return inline(row.name ?? "");
          return codeSpan(singleLine(row[key] ?? ""));
        }),
      ),
    ),
  ].join("\n");
}

interface Owner {
  path: string[];
  level: number;
  // Every heading in a component starts with these names.
  names?: string[];
}

export function renderModuleMarkdown({ page, notices }: ModuleModel): string {
  const blocks: string[] = [];
  function add(block: string) {
    if (block) blocks.push(block);
  }

  function heading(
    owner: Owner,
    name: string,
    level = getChildLevel(owner.level),
  ): Owner {
    const path = [...owner.path, name];
    const names = owner.names && [...owner.names, name];
    const text = (names ?? (level === owner.level ? path : [name]))
      .map(inline)
      .join(" > ")
      .replace(/(^|\s)(#+)$/, "$1\\$2");
    add(`${"#".repeat(level)} ${text}`);
    return { path, level, names };
  }

  function caption(text: string | undefined) {
    if (text?.trim()) add(`**${inline(text)}**`);
  }

  function metadata(node: ModuleNode, columns: ModuleColumn[] = []) {
    const items: string[] = [];
    const label = (key: ModuleColumn["key"]) =>
      inline(columnLabel(columns, key));
    const value = node.default ?? node.fieldDefault;
    if (node.type) items.push(`${label("type")}: ${typeText(node)}`);
    if (node.deprecated) items.push("Deprecated");
    if (value !== undefined)
      items.push(`${label("default")}: ${codeSpan(singleLine(value))}`.trim());
    const choices = choiceItems(node).map((choice) => `  - ${choice}`);
    if (choices.length) items.push(["One of:", ...choices].join("\n"));
    add(list([...items, ...factItems(node)]));
  }

  function section(node: ModuleNode, parent: Owner, columns?: ModuleColumn[]) {
    const name = singleLine(node.name ?? "") || "(unnamed)";
    const owner = heading(parent, name, node.level);
    if (node.component) owner.names = [shortName(name)];
    metadata(node, columns);
    content(node, owner);
  }

  function content(node: ModuleNode, owner: Owner): boolean {
    caption(node.description_title);
    for (const part of descriptionParts(node.description ?? []))
      add(part.kind === "code" ? fence(part.text) : paragraph(part.text));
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
      factItems(example).forEach(add);
      const value = text.join("\n");
      const first = value.trimStart()[0];
      add(
        fence(
          value,
          first === "{" || first === "[" || first === '"' ? "json" : "",
        ),
      );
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
      if (!showsColumns(nodes, columns))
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
      metadata(child);
      divided = content(child, owner);
    }
    return divided;
  }

  const title = singleLine(page.name ?? "");
  add(`# ${inline(title)}`);
  for (const notice of notices) add(paragraph(notice));
  metadata(page);
  content(page, { path: [], level: 1 });
  return blocks.join("\n\n") + "\n";
}
