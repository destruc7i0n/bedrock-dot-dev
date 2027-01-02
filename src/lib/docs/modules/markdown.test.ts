import { expect, test } from "bun:test";
import { DomUtils, parseDocument } from "htmlparser2";

import { renderModuleMarkdown } from "./markdown";
import type { ModuleColumn, ModuleDocument, ModuleNode } from "./model";

const columns: ModuleColumn[] = [
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "default", label: "Default Value" },
  { key: "description", label: "Description" },
];

function render(nodes: ModuleNode[], document: Partial<ModuleDocument> = {}) {
  return renderModuleMarkdown({
    page: { name: "Test", level: 1, nodes },
    generatedTitle: "TEST DOCUMENTATION",
    notices: [],
    sidebar: [],
    ...document,
  });
}

function parse(markdown: string) {
  const page = parseDocument(
    Bun.markdown.html(markdown, { tables: true, tasklists: true }),
  );
  const all = (tag: string) => DomUtils.getElementsByTagName(tag, page);
  return {
    all,
    text: (tag: string) => all(tag).map((e) => DomUtils.textContent(e)),
  };
}

test("the page is the only title, with its own content and no index", () => {
  const markdown = render([], {
    page: {
      name: "Things (b)",
      id: "Things (b)",
      level: 1,
      type: "Object",
      description: ["About things."],
      nodes: [{ name: "x|y", id: "x|y", level: 2 }],
      examples: [{ text: ["sample"] }],
    },
    notices: ["Version: 1.26.70.3", "This is a preview."],
    sidebar: [
      { header: { title: "Things (b)", id: "Things (b)" }, elements: [] },
    ],
  });
  const { all, text } = parse(markdown);
  expect(text("h1")).toEqual(["Things (b)"]);
  expect(text("h2")).toEqual(["x|y", "Examples"]);
  expect(all("a").map(({ attribs }) => attribs.id)).toEqual([
    "Index",
    "Things (b)",
    "x|y",
  ]);
  expect(text("p").slice(0, 2)).toEqual([
    "Version: 1.26.70.3",
    "This is a preview.",
  ]);
  expect(text("p")).toContain("About things.");
  expect(text("code")).toContain("Object");
  expect(text("pre").map((sample) => sample.trimEnd())).toEqual(["sample"]);
});

test("definitions nest their fields and keep the original column labels", () => {
  const required = columns.map((column) =>
    column.key === "default" ? { ...column, label: "Required?" } : column,
  );
  const markdown = render([
    {
      name: "Components",
      id: "Components",
      layout: "definitions",
      columns,
      nodes: [
        {
          name: "minecraft:rule",
          id: "minecraft:rule",
          type: "JSON Object",
          description: ["Decides.", "", "Then acts."],
          layout: "fields",
          columns: required,
          nodes: [
            {
              name: "from",
              id: "minecraft:rule.from",
              type: "List<String>",
              default: "false",
            },
          ],
        },
      ],
    },
  ]);
  const { text } = parse(markdown);
  expect(text("h2")).toEqual(["Components"]);
  expect(text("h3")).toEqual(["minecraft:rule"]);
  expect(text("h4")).toEqual(["from"]);
  const lines = text("p");
  for (const { label } of [...columns, ...required])
    expect(lines.join("\n")).toContain(label);
  expect(lines).toContain("Decides.");
  expect(lines).toContain("Then acts.");
  expect(text("code")).toEqual(["JSON Object", "List<String>", "false"]);
});

test("an empty type is left out, but every default is kept", () => {
  const markdown = render([
    {
      name: "Fields",
      layout: "fields",
      columns,
      nodes: [
        { name: "a", type: "", default: "1" },
        { name: "b", type: "", default: "0" },
        { name: "c", type: "Integer", default: "" },
        { name: "d", type: "" },
      ],
    },
  ]);
  expect(markdown).toEndWith(`### a

Default Value: \`1\`

### b

Default Value: \`0\`

### c

Type: \`Integer\` · Default Value:

### d
`);
});

test("simple rows make a table without losing pipes, targets or values", () => {
  const markdown = render([
    {
      name: "Rows",
      nodes_title: "List of rows",
      layout: "table",
      columns,
      nodes: [
        {
          name: "a|b",
          id: "a|b",
          type: "`x` | <float>",
          default: "['north', 'a|b']",
          description: ["", "Uses `a || b` or c | d."],
        },
        { description: ["No name"] },
        { name: "empty" },
      ],
    },
  ]);
  expect(markdown).toContain("**List of rows**\n\n| Name | Type |");
  const { all, text } = parse(markdown);
  expect(text("th")).toEqual(columns.map(({ label }) => label));
  expect(text("td")).toEqual([
    "a|b",
    "`x` | <float>",
    "['north', 'a|b']",
    "Uses a || b or c | d.",
    ...["", "", "", "No name"],
    ...["empty", "", "", ""],
  ]);
  expect(all("a").map((a) => a.attribs.id)).toEqual(["Index", "a|b"]);
});

test("one detailed row turns the whole table into sections, in order", () => {
  const rows: ModuleNode[] = [
    { name: "a", description: ["One line"] },
    { type: "String" },
    { name: "b", description: ["Two", "lines"] },
  ];
  const { text } = parse(
    render([{ name: "Rows", layout: "table", columns, nodes: rows }]),
  );
  expect(text("table")).toEqual([]);
  expect(text("h3")).toEqual(["a", "(unnamed)", "b"]);

  const escaped = parse(
    render([{ layout: "table", columns, nodes: [{ default: "\\|" }] }]),
  );
  expect(escaped.text("table")).toEqual([]);
  expect(escaped.text("code")).toEqual(["\\|"]);
});

test("examples stay verbatim, separate and with their owner", () => {
  const text = ["", "\t{", "```", "````", "  <a>&amp;\\", "}  ", "", ""];
  const child = { name: "child", examples: [{ text: ["same"] }] };
  const markdown = render([
    {
      name: "Owner",
      nodes: [child],
      examples_title: "Samples",
      examples: [
        { name: "First *one*", text },
        { text: ["same"] },
        { text: ["same"] },
        { text: [] },
      ],
    },
  ]);
  const fences = [
    ...markdown.matchAll(/^(`{3,})(?:json)?\n([\s\S]*?)\n\1$/gm),
  ].map((match) => match[2]);
  expect(fences).toEqual(["same", text.join("\n"), "same", "same", ""]);
  expect(parse(markdown).text("h3")).toEqual(["child", "Samples"]);
  expect(markdown.indexOf("### Samples")).toBeGreaterThan(
    markdown.indexOf("same"),
  );
  expect(markdown).toContain("`````json\n\n\t{\n");
});

test("unnamed content returns to its owner after a named section", () => {
  const { text } = parse(
    render([
      {
        name: "Owner",
        nodes: [
          { description: ["First"] },
          { name: "child" },
          { description: ["Second"] },
          { description: ["Third"] },
        ],
      },
    ]),
  );
  expect(text("h3")).toEqual(["child", "Owner (continued)"]);
});

test("headings below level six spell out their owners", () => {
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  const nodes = names.reduceRight<ModuleNode[]>(
    (nodes, name) => [{ name, id: name, nodes }],
    [],
  );
  const { text } = parse(render(nodes));
  expect(text("h6")).toEqual([
    "e",
    "a > b > c > d > e > f",
    "a > b > c > d > e > f > g",
  ]);
});

test("prose is literal, except for balanced inline code", () => {
  const lines = [
    "Use `loop(<count>, <expression>);` for <count>",
    "low to high`.  Use `math.random`",
    "<script>alert(1)</script> &lt; a <= b && c",
    "*all* _any_ snake_case_name ~~old~~ **x** 2 * 3",
    "[link](https://example.com) [x]: y ![i](j)",
    "# not a heading",
    "> not a quote",
    "+ not a list",
    "1. not a list",
    "12) not a list",
    "12.5",
    "- \tnot a list",
    "_`x`",
    "&#42; &copy;",
    "---",
    "===",
    "~~~",
    "```json",
    "    indented",
    "a | b",
    "back\\slash \\* \\",
    "https://example.com/a_b_",
  ];
  const { all, text } = parse(render([{ description: lines }]));
  expect(text("p").map((p) => p.replace(/\s+/g, " "))).toEqual(
    lines.map((line, i) =>
      (i === 0 || line === "_`x`" ? line.replaceAll("`", "") : line)
        .trim()
        .replace(/\s+/g, " "),
    ),
  );
  expect(text("code")).toEqual(["loop(<count>, <expression>);", "x"]);
  for (const tag of ["script", "em", "strong", "del", "img", "li", "hr", "pre"])
    expect(all(tag), tag).toHaveLength(0);
});

test("source bullets become a list and names stay searchable", () => {
  const markdown = render([
    { name: "item_specific_speeds", description: ["- one", "- [x] two"] },
  ]);
  expect(markdown).toContain("## item_specific_speeds\n");
  const { all, text } = parse(markdown);
  expect(text("li").map((li) => li.trim())).toEqual(["one", "[x] two"]);
  expect(all("input")).toHaveLength(0);
});

test("escapes prose only where Markdown would change it", () => {
  const literal = [
    "a_b 2 * 3 < 4 & x [optional] (y) ~",
    "https://example.org/a_b?a=1&b=2",
    "12.5",
  ];
  const markdown = render([{ description: literal }]);
  for (const line of literal) expect(markdown).toContain(`\n${line}\n`);
  const url = "HTTP://example.org/~a_b_";
  expect(render([{ description: [`${url} _after_`] }])).toContain(
    `${url} \\_after\\_`,
  );
});
