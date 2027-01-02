import { expect, test } from "bun:test";
import { DomUtils, parseDocument as parseHtml } from "htmlparser2";

import { parseDocument } from "../html/parse";
import { buildSidebar } from "../html/sidebar";
import { matchArchive } from "./archive";
import { assertCoverage, type ArchivedPage } from "./coverage";
import { ModuleError, readModule, type DocNode } from "./input";
import { renderModuleMarkdown } from "./markdown";
import { createModel, createOutline, namespacePrefix } from "./model";
import { renderModuleHtml } from "./render";

const doc = { major: "1.26.0.0", minor: "1.26.70.3", file: "Blocks" };
const end = '<a href="#Index">Back to top</a><br><br>\n';
const cell = (text: string) => `<td style="padding:7px">${text}</td>\n`;
const row = (...cells: string[]) => `<tr>\n${cells.map(cell).join("")}</tr>\n`;
const example = (text: string, name = "") =>
  `${name}<br / ><textarea readonly="true" cols="9" rows="2">\n${text}\n\n</textarea> </br>\n`;
const head = (...labels: string[]) =>
  `<tr> ${labels.map((label) => `<th>${label}</th>`).join(" ")} </tr>\n`;

const archive = `<h1>BLOCKS DOCUMENTATION </br>Version: 1.26.70.3</h1>
Preview notice<br/>
<h2><p id="Index">Index</p></h2>
<table border="1">
<tr> <th><a href="#Blocks">Blocks</a></th> </tr>
<tr> <td> <a href="#Fields"> Fields</a> </tr> </td>
<tr> <td> <a href="#Notes"> Notes</a> </tr> </td>
</table>
<a href="#Index">Back to top</a>
<h1><p id="Blocks">Blocks</p></h1>

<h1><p id="Fields">Fields</p></h1>

Use controller.<name> here.</br></br>Second line.</br><h2>All fields</h2>

<table border="1">
${head("Name", "Type", "Required?", "Description")}${row(
  "size",
  "Integer",
  "Optional",
  `The size.</br><h3><p id="unit">unit</p></h3>\n\nPixels.</br>${end}`,
)}${row("shape", "String", "Required", "The shape.</br>")}</table>
<h2>Examples</h2>
${example('"a": "<div>"', "First")}${example("same", "Second")}${example("same", "Third")}${end}
<h1><p id="Notes">Notes</p></h1>

\`\`\`</br>{</br>  "schema": "<float>"</br>}</br>\`\`\`</br><h2><p id="unit">unit</p></h2>

Another unit.</br>${end}<br><br>
<h1><p id="Tags">Tags</p></h1>

<h2></h2>

<table border="1">
${head("Tag", "ID")}${row("wood", "1</br>")}${row("stone", "2</br>")}</table>
${end}<br><br>
`;

const fields = {
  name: "Fields",
  description: ["Use controller.<name> here.", "", "Second line."],
  nodes_title: "All fields",
  nodes_as_table: true,
  table_name_title: "Name",
  table_type_title: "Type",
  table_default_title: "Required?",
  table_description_title: "Description",
  nodes: [
    {
      name: "size",
      type: "Integer",
      default: "Optional",
      description: ["The size."],
      nodes: [{ name: "unit", type: "Text", description: ["Pixels."] }],
    },
    {
      name: "shape",
      type: "String",
      default: "Required",
      description: ["The shape."],
    },
  ],
  examples_title: "Examples",
  examples: [
    { name: "First", text: ['"a": "<div>"'] },
    { name: "Second", text: ["same"] },
    { name: "Third", text: ["same"] },
  ],
} satisfies DocNode;
const notes: DocNode = {
  name: "Notes",
  description: ["```", "{", '  "schema": "<float>"', "}", "```"],
  nodes: [{ name: "unit", description: ["Another unit."] }],
};
const tags: DocNode = {
  name: "Tags",
  nodes_as_table: true,
  table_name_title: "Tag",
  table_description_title: "ID",
  nodes: [
    { name: "wood", description: ["1"] },
    { name: "stone", description: ["2"] },
  ],
};
type Fields = Omit<typeof fields, "nodes"> & { nodes: DocNode[] };

function read(source: string): ArchivedPage {
  const parsed = parseDocument(source, doc.file);
  const [index, title] = parsed.edits.filter(({ kind }) => kind === "heading");
  return { parsed, index, title, sidebar: buildSidebar(parsed) };
}

function build(edit: (fields: Fields, notes: DocNode) => void = () => {}) {
  const [a, b]: [Fields, DocNode] = structuredClone([fields, notes]);
  edit(a, b);
  const raw = {
    name: "Blocks",
    nodes: [{ name: "Blocks", nodes: [a, b, tags] }],
  };
  const archived = read(archive);
  const { parsed, title, sidebar } = archived;
  const outline = createOutline(doc.file, readModule(JSON.stringify(raw), doc));
  const targets = parsed.edits.filter((edit) => "id" in edit);
  const ids = matchArchive(parsed, title.start, outline.roots);
  const model = createModel(outline, {
    title: "BLOCKS DOCUMENTATION Version: 1.26.70.3",
    notices: ["Preview notice"],
    sidebar,
    ids,
    reserved: targets.map(({ id }) => id),
  });
  return {
    archived,
    model,
    ids,
    html: renderModuleHtml(model),
    markdown: renderModuleMarkdown(model),
  };
}

test("accepts the archived content, extra values and both formats", () => {
  for (const edit of [
    undefined,
    (f: Fields) => {
      f.nodes.splice(1, 0, { name: "extra", type: "New", default: "0" });
      f.nodes[2].examples = [{ name: "More", text: ["\t{", "", "```", "}"] }];
      f.examples.push({ name: "Fourth", text: ["same"] });
      f.description.push("More `inline <code>` and a - list | pipe.");
    },
  ]) {
    const { archived, model, ids, html, markdown } = build(edit);
    expect(() =>
      assertCoverage(archived, model, ids, html, markdown),
    ).not.toThrow();
  }
});

const mismatches: Record<string, (fields: Fields, notes: DocNode) => void> = {
  "a missing line": (f) => f.description.pop(),
  "reordered lines": (f) => f.description.reverse(),
  "a changed placeholder": (f) => {
    f.description[0] = "Use controller. here.";
  },
  "changed schema indentation": (_, n) => {
    n.description![2] = n.description![2].trim();
  },
  "a missing row": (f) => f.nodes.pop(),
  "reordered rows": (f) => f.nodes.reverse(),
  "types swapped between rows": ({ nodes: [a, b] }) =>
    ([a.type, b.type] = [b.type, a.type]),
  "a missing default": (f) => delete f.nodes[1].default,
  "a renamed column": (f) => {
    f.table_default_title = "Default Value";
  },
  "a missing table title": (f) => {
    f.nodes_title = "";
  },
  "descriptions swapped between rows": ({ nodes: [a, b] }) =>
    ([a.description, b.description] = [b.description, a.description]),
  "content swapped between repeated names": (f, n) => {
    const [a, b] = [f.nodes[0].nodes![0], n.nodes![0]];
    [a.description, b.description] = [b.description, a.description];
  },
  "a missing repeated example": (f) => f.examples.pop(),
  "swapped captions": ({ examples: [, b, c] }) =>
    ([b.name, c.name] = [c.name, b.name]),
  "a caption given to new code": (f) => {
    f.examples.splice(
      1,
      1,
      { name: "Second", text: ["other"] },
      { name: "", text: ["same"] },
    );
  },
  "changed example text": (f) => {
    f.examples[0].text = ['"a": ""'];
  },
  "a renamed section": (_, n) => {
    n.nodes![0].name = "units";
  },
};
for (const [name, edit] of Object.entries(mismatches))
  test("rejects a module with " + name, () => {
    expect(() => build(edit)).toThrow(ModuleError);
  });

test("reports where the module differs", () => {
  expect(() => build((f) => f.nodes[0].nodes!.pop())).toThrow(
    'unmatched Description in Blocks > Fields > size, found "unit"',
  );
});

function elementHtml(html: string, tag: string, index = 0) {
  const doc = parseHtml(html, { withStartIndices: true, withEndIndices: true });
  const element = DomUtils.getElementsByTagName(tag, doc.children)[index];
  return html.slice(element.startIndex!, element.endIndex! + 1);
}

const fixture = build();
const notesHeading = elementHtml(fixture.html, "h2", 1);
const fieldHeading = elementHtml(fixture.html, "h3");
const secondExample = fixture.html.slice(
  fixture.html.indexOf("<p>Second</p>"),
  fixture.html.indexOf("<p>Third</p>"),
);
const title = fixture.markdown.split("\n")[0];
const unit = "### unit";

type Output = "html" | "markdown";
const outputs: [string, Output, string, string][] = [
  ["a missing line", "html", "<p>Second line.</p>", ""],
  [
    "a swallowed placeholder",
    "html",
    "controller.&lt;name&gt;",
    "controller.<name>",
  ],

  ["a missing label", "html", "Required?", ""],
  ["a repeated example", "html", secondExample, "$&$&"],
  ["a changed example", "html", "same", "other"],
  [
    "content outside its section",
    "html",
    "<p>Another unit.</p></section>",
    "</section><p>Another unit.</p>",
  ],
  ["content between rows", "html", "</tr><tr>", "</tr><p>Lost</p><tr>"],
  ["a missing cell", "html", "<td>wood</td>", ""],

  ["a renamed column", "html", ">Tag<", ">Name<"],
  [
    "a repeated row",
    "html",
    "<tr><td>stone</td><td><p>2</p></td></tr>",
    "$&$&",
  ],

  ["a missing cell", "markdown", "| wood | 1 |", "| wood | |"],
  ["a renamed column", "markdown", "| Tag |", "| Name |"],
  ["a missing row", "markdown", "\n| stone | 2 |", ""],
  ["a repeated target", "html", 'id="Fields"', 'id="Blocks"'],
  ["a link to another section", "html", 'href="#Notes"', 'href="#Fields"'],
  ["an invalid link", "html", 'href="#Notes"', 'href="#%"'],
  ["a missing line", "markdown", "Second line.\n", ""],
  ["a swallowed placeholder", "markdown", "\\<name>", "<name>"],

  ["a missing label", "markdown", "Required?", ""],
  ["changed example text", "markdown", "<div>", "<p>"],
  ["changed schema indentation", "markdown", '  "schema"', ' "schema"'],
  ["an unclosed fence", "markdown", "```\n\n" + unit, unit],
  ["a target", "markdown", "## Notes", '## <a id="Notes"></a>Notes'],
  [
    "content under another heading",
    "markdown",
    unit + "\n\nAnother unit.",
    "Another unit.\n\n" + unit,
  ],
  ["a section at the wrong level", "markdown", "## Notes", "### Notes"],
  ["a second page title", "html", elementHtml(fixture.html, "h1"), "$&$&"],
  ["a second page title", "markdown", title + "\n", "$&\n$&"],
  ["the archived title", "html", ">Blocks<", ">BLOCKS DOCUMENTATION<"],
  ["the archived title", "markdown", "# Blocks", "# BLOCKS DOCUMENTATION"],
  ["no target for index links", "html", '<a id="Index"></a>', ""],
  [
    "a skipped level",
    "html",
    notesHeading,
    notesHeading.replaceAll("h2", "h3"),
  ],
  ["a closed disclosure", "html", "<details open", "<details"],
  ["another kind of disclosure", "html", "module-disclosure", "other"],
  ["content before the heading", "html", "<summary>", "<summary>Text"],
  ["content outside the disclosure", "html", "</details>", "</details><p></p>"],
  ["text after the end", "markdown", "| stone | 2 |", "$&\n\nMore."],
];
for (const [name, format, from, to] of outputs)
  test(`rejects ${format} with ${name}`, () => {
    const { archived, model, ids, ...page } = build();
    const original = page[format];
    page[format] = original.replace(from, to);
    expect(page[format]).not.toBe(original);
    const { html, markdown } = page;
    expect(() => assertCoverage(archived, model, ids, html, markdown)).toThrow(
      ModuleError,
    );
  });

for (const format of ["html", "markdown"] as const) {
  for (const [left, right] of [
    ["Integer", "Optional"],
    ["wood", "stone"],
  ]) {
    test(`rejects swapped ${left} and ${right} in ${format}`, () => {
      const { archived, model, ids, html, markdown } = fixture;
      const original = fixture[format];
      const swapped = original
        .replace(left, "__swap__")
        .replace(right, left)
        .replace("__swap__", right);
      expect(() =>
        assertCoverage(
          archived,
          model,
          ids,
          format === "html" ? swapped : html,
          format === "markdown" ? swapped : markdown,
        ),
      ).toThrow(ModuleError);
    });
  }
}

test("rejects missing or nested disclosures", () => {
  const { archived, model, ids, html, markdown } = fixture;
  const missing = html
    .replaceAll('<details open class="module-disclosure"><summary>', "")
    .replaceAll("</summary>", "")
    .replaceAll("</details>", "");
  const nested = html.replace(
    fieldHeading,
    `<details open class="module-disclosure"><summary>${fieldHeading}</summary></details>`,
  );
  for (const changed of [missing, nested]) {
    expect(changed).not.toBe(html);
    expect(() =>
      assertCoverage(archived, model, ids, changed, markdown),
    ).toThrow(ModuleError);
  }
});

test("rejects a moved target and a changed introduction or sidebar", () => {
  const { archived, model, ids, html, markdown } = build();
  const { page } = model;
  const check = (changes: object) => () =>
    assertCoverage(archived, { ...model, ...changes }, ids, html, markdown);
  expect(check({})).not.toThrow();
  expect(check({ page: { ...page } })).toThrow("wrong target for Blocks");
  const [first, ...others] = page.nodes!;
  page.nodes = others;
  expect(check({})).toThrow("wrong target for Fields");
  page.nodes = [first, ...others];
  first.id = "Other";
  expect(check({})).toThrow("wrong target for Fields");
  first.id = "Fields";
  expect(check({ generatedTitle: "" })).toThrow("changed introduction");
  for (const generatedTitle of [
    "BLOCKS DOCUMENTATION Version:",
    "ITEM DOCUMENTATION",
  ])
    expect(check({ generatedTitle })).toThrow("hidden title");
  expect(check({ notices: [] })).toThrow("changed introduction");
  expect(check({ sidebar: [] })).toThrow("missing sidebar link");
});

test("rejects unknown and malformed properties with their path", () => {
  const read = (value: unknown) => () => readModule(JSON.stringify(value), doc);
  const page = (node: object) => ({
    name: "Blocks",
    nodes: [{ nodes: [node] }],
  });
  const known = {
    header_level: 2,
    show_in_index: true,
    examples_print_mode: "code",
  };
  expect(read(page(known))).not.toThrow();
  const at = "module.nodes[0].nodes[0]";
  for (const [node, reason] of [
    [{ deprecated: "Use x" }, `"deprecated" at ${at}`],
    [{ constructor: "x" }, `"constructor" at ${at}`],
    [{ default: 5 }, `at ${at}.default`],
    [{ description: ["a", { link: "b" }] }, `at ${at}.description[1]`],
    [{ examples_print_mode: "table" }, `at ${at}.examples_print_mode`],
    [{ examples: [{ text: ["a"], note: "b" }] }, `"note" at ${at}.examples[0]`],
    [{ examples: [{ name: "a" }] }, `at ${at}.examples[0].text`],
    [{ nodes: [null] }, `at ${at}.nodes[0]`],
    [{ name: "\ud800" }, `at ${at}.name`],
  ] as const)
    expect(read(page(node))).toThrow(reason);
  expect(read({ ...page({}), notes: "x" })).toThrow('"notes" at module');
  expect(read({ ...page({}), name: "Items" })).toThrow("identity mismatch");
  expect(read([])).toThrow("at module");
  expect(() => readModule("{", doc)).toThrow("invalid JSON in the module");
});

test("rejects content around the index that neither output would show", () => {
  const { model, ids, html, markdown } = build();
  const back = '</table>\n<a href="#Index">Back to top</a>\n';
  const check = (from: string, to: string) => {
    const changed = archive.replace(from, to);
    expect(changed).not.toBe(archive);
    const archived = read(changed);
    return () => assertCoverage(archived, model, ids, html, markdown);
  };
  for (const extra of [
    "IMPORTANTNOTICE deprecated.<br/>",
    "<h2>IMPORTANTNOTICE</h2>",
    "<table><tr><td>IMPORTANTNOTICE</td></tr></table>",
    '<table><tr><td><a href="#Notes">Notes</a></td></tr></table>',
    "<hr>",
  ]) {
    const reason = "unexpected content around the index";
    expect(check(back, back + extra)).toThrow(reason);
    expect(check('<table border="1">', extra + '<table border="1">')).toThrow(
      ModuleError,
    );
  }
  expect(check("Fields</a> </tr>", "Fields</a> Note. </tr>")).toThrow(
    "unexpected content around the index",
  );
  expect(check(">Index</p>", ">Index. Note.</p>")).toThrow(
    "unexpected content around the index",
  );
  expect(check(back, back + "<br><br>\n")).not.toThrow();
});

test("rejects archived structure only outside examples", () => {
  const { model } = build();
  const match = (from: string, to: string) => () => {
    const { parsed, title } = read(archive.replace(from, () => to));
    return matchArchive(parsed, title.start, [model.page]);
  };
  for (const markup of [
    "<hr>",
    "<li>",
    "<!-- note -->",
    "<b>bold</b>",
    '<a href="/x">link</a>',
    "&nbsp;",
  ])
    expect(match("Pixels.", markup + "Pixels.")).toThrow("unsupported markup");
  for (const span of ['rowspan="2"', "colspan=2", 'style="" ROWSPAN="2"'])
    expect(match("<th>Tag</th>", `<th ${span}>Tag</th>`)).toThrow(
      "unsupported table markup",
    );
  const code = '<hr><img><td rowspan="2">&nbsp;</td>';
  model.page.nodes![0].examples![0].text = [code];
  expect(match('"a": "<div>"', code)).not.toThrow();
});

test("quoted identifiers keep their quotes outside namespace styling", () => {
  expect(namespacePrefix('"minecraft:connection"')).toBe("");
  expect(namespacePrefix("minecraft:connection")).toBe("minecraft:");
});

test("archive prose preserves multiword placeholders between line breaks", () => {
  const { page } = build().model;
  const text = "Use <if true> or <any array element> here.";
  const archived = read(archive.replace("Use controller.<name> here.", text));
  page.nodes![0].description![0] = text;
  expect(() =>
    matchArchive(archived.parsed, archived.title.start, [page]),
  ).not.toThrow();
});

test("checks marked code in table names in both formats", () => {
  const name = "`wood` or <any>";
  const source = archive.replace(cell("wood"), cell(name));
  expect(source).not.toBe(archive);
  const { page, ...rest } = build().model;
  const archived = read(source);
  const table = page.nodes![2];
  table.nodes![0].name = name;
  const ids = matchArchive(archived.parsed, archived.title.start, [page]);
  const model = { page, ...rest };
  const html = renderModuleHtml(model);
  const markdown = renderModuleMarkdown(model);
  const check = (html: string) => () =>
    assertCoverage(archived, model, ids, html, markdown);
  expect(check(html)).not.toThrow();
  const shown = elementHtml(html, "td");
  expect(shown).toContain('class="module-value');
  for (const wrong of [
    "<td>`wood` or &lt;any&gt;</td>",
    "<td>wood</td>",
    "<td>wood or </td>",
  ])
    expect(check(html.replace(shown, wrong))).toThrow("wrong Tag cell");
});

test("an empty type is absent, but its default is still required", () => {
  const { archived, model, ids, html, markdown } = build((f) => {
    f.nodes.splice(1, 0, { name: "extra", type: "", default: "1" });
  });
  const check = (output: string) => () =>
    assertCoverage(archived, model, ids, html, output);
  expect(check(markdown)).not.toThrow();
  expect(check(markdown.replace("Required?: `1`", ""))).toThrow(ModuleError);
});

test("accepts an unnamed group that only the module has", () => {
  const { archived, model } = build();
  const { parsed, title } = archived;
  const extra = { description: ["Extra."] };
  const added = [extra, model.page, extra];
  expect(() => matchArchive(parsed, title.start, added)).not.toThrow();
});
