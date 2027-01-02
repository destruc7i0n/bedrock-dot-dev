import { expect, spyOn, test } from "bun:test";
import { DomUtils, parseDocument } from "htmlparser2";

import { prepareDoc, processDoc } from "../process";
import type { DocNode } from "./input";
import { createModel, createOutline, descriptionParts } from "./model";
import * as renderer from "./render";
import { getHtml, renderModuleHtml } from "./render";

const doc = { major: "1.26.0.0", minor: "1.26.70.3", file: "Widgets" };
const intro = `<h1>WIDGETS DOCUMENTATION </br>Version: 1.26.70.3</h1>
Preview notice.<br/>Isn't final.<br/>
<h2><p id="Index">Index</p></h2>
<table border="1">
<tr> <th><a href="#Widgets">Widgets</a></th> </tr>
<tr> <td> <a href="#Parts"> Parts</a> </tr> </td>
<tr> <td> <a href="#Usage"> Usage</a> </tr> </td>
</table>
<a href="#Index">Back to top</a>
`;
const back = `<a href="#Index">Back to top</a><br><br>\n`;
const html = `${intro}<h1><p id="Widgets">Widgets</p></h1>
<h1><p id="Parts">Parts</p></h1>
<table><tr> <th>Part</th> <th>Description</th> </tr>
<tr><td>dial</td><td>Turns.</br></td></tr>
</table>
${back}<h1><p id="Usage">Usage</p></h1>
Read me.</br>
${back}${back}`;

const field = (name: string): DocNode => ({ name, type: "Integer" });
const part = (name: string, ...fields: string[]): DocNode => ({
  name,
  nodes_as_table: true,
  nodes: fields.map(field),
});
const parts: DocNode = {
  name: "Parts",
  nodes_as_table: true,
  table_name_title: "Part",
  table_description_title: "Description",
  nodes: [
    {
      ...part("dial", "speed", "size"),
      description: ["Turns."],
      examples: [
        { name: "First", text: ["{", '\t"a": "<b>"', "", "}"] },
        { text: ["same"] },
        { text: ["same"] },
      ],
    },
    part("lever", "speed"),
    part("switch", "speed"),
  ],
};
const usage: DocNode = { name: "Usage", description: ["Read me."] };
const nodes: DocNode[] = [{ name: "Widgets", nodes: [parts, usage] }];
const toModule = (value: unknown) => JSON.stringify(value);
const module = toModule({ name: "Widgets", nodes });

function render(nodes: DocNode[], reserved: string[] = []) {
  const model = createModel(createOutline("Test", nodes), {
    title: "TEST DOCUMENTATION",
    notices: [],
    sidebar: [],
    ids: new Map(),
    reserved,
  });
  const html = renderModuleHtml(model);
  return { model, html, page: parseDocument(html) };
}
const byClass = (name: string, page: ReturnType<typeof parseDocument>) =>
  DomUtils.getElementsByTagName("*", page).filter(({ attribs }) =>
    attribs.class?.split(" ").includes(name),
  );

const sourceOf = (example: Parameters<typeof DomUtils.textContent>[0]) =>
  DomUtils.textContent(DomUtils.getElementsByTagName("pre", example));

test("renders one module as HTML and native Markdown", () => {
  const page = prepareDoc({ html, module }, doc, true);
  expect(page.fallbackReason).toBeUndefined();
  expect(page.module).toBeDefined();
  for (const id of [
    "Widgets",
    "Parts",
    "Usage",
    "Parts.dial",
    "Parts.dial.speed",
  ]) {
    expect(getHtml(page)).toContain(`id="${id}"`);
  }
  for (const output of [getHtml(page), page.markdown])
    for (const text of ["Version: 1.26.70.3", "Preview notice."])
      expect(output).toContain(text);
  expect(page.markdown).not.toContain("<section");
});

test("lists definitions in the sidebar without moving later sections", () => {
  const { sidebar } = prepareDoc({ html, module }, doc, false);
  expect(sidebar.map(({ header }) => header.id)).toEqual([
    "Widgets",
    "Parts",
    "Usage",
  ]);
  expect(sidebar[1].elements).toEqual([
    {
      id: "Parts.dial",
      title: "dial",
      fields: [
        { id: "Parts.dial.speed", title: "speed" },
        { id: "Parts.dial.size", title: "size" },
      ],
    },
    {
      id: "Parts.lever",
      title: "lever",
      fields: [{ id: "Parts.lever.speed", title: "speed" }],
    },
    {
      id: "Parts.switch",
      title: "switch",
      fields: [{ id: "Parts.switch.speed", title: "speed" }],
    },
  ]);
});

test("does not repeat definitions the index already lists", () => {
  const listed = { id: "dial", title: "dial" };
  const outline = createOutline("Test", [parts]);
  const [converted] = outline.roots;
  const { sidebar } = createModel(outline, {
    title: "",
    notices: [],
    sidebar: [
      {
        header: { id: "Parts", title: "Parts" },
        elements: [listed, { id: "Usage", title: "Usage" }],
      },
    ],
    ids: new Map([
      [converted, "Parts"],
      [converted.nodes![0], "dial"],
    ]),
    reserved: ["Parts", "dial", "Usage"],
  });
  expect(
    sidebar.map(({ header, elements }) => [
      header.id,
      elements.map(({ id }) => id),
    ]),
  ).toEqual([
    ["Parts", ["dial", "Parts.lever", "Parts.switch"]],
    ["Usage", []],
  ]);
});

test("leaves definitions and fields in the group that already lists them", () => {
  const outline = createOutline("Test", [parts]);
  const [converted] = outline.roots;
  const [dial, lever, plunger] = converted.nodes!;
  const entry = (id: string) => ({ id, title: id });
  const { sidebar } = createModel(outline, {
    title: "",
    notices: [],
    sidebar: [
      { header: entry("Parts"), elements: [] },
      { header: entry("lever"), elements: [entry("switch"), entry("size")] },
    ],
    ids: new Map([
      [converted, "Parts"],
      [dial.nodes![1], "size"],
      [lever, "lever"],
      [plunger, "switch"],
    ]),
    reserved: ["Parts", "lever", "switch", "size"],
  });
  expect(sidebar.map((group) => group.elements.map(({ id }) => id))).toEqual([
    ["Parts.dial"],
    ["switch", "size"],
  ]);
  expect(sidebar[0].elements[0].fields).toEqual([
    { id: "Parts.dial.speed", title: "speed" },
  ]);
});

test("gives headings, but not rows, a keyboard-focusable link", () => {
  const thing = part("test:thing", "row");
  thing.nodes!.push({ type: "Integer" });
  const { page } = render([thing, { name: "Note: x y" }]);
  const links = byClass("hash-link", page).map(({ attribs }) => [
    decodeURIComponent(attribs.href),
    attribs.tabindex !== "-1",
  ]);
  expect(links).toEqual([
    ["#module.test:thing", true],
    ["#module.test:thing.row", false],
    ["#module.Note:-x-y", true],
  ]);
});

test("keeps the archived page in both formats if the module is rejected", () => {
  const original = processDoc(html, doc);
  const markdown = processDoc(html, doc, "markdown").html;
  for (const bad of ["{", module.replace("Read me.", "Missing")]) {
    const page = prepareDoc({ html, module: bad }, doc, true);
    const { fallbackReason } = page;
    expect(fallbackReason).toBeTruthy();
    expect(page).toEqual({ ...original, markdown, fallbackReason });
  }
});

test("module notices preserve text across archive line breaks and a JSON byte order mark", () => {
  const source = html.replace(
    "Preview notice.<br/>",
    "Preview notice.<br>Next line.</br>",
  );
  const page = prepareDoc(
    { html: source, module: "\uFEFF" + module },
    doc,
    true,
  );
  expect(page.module).toBeDefined();
  expect(page.markdown).toContain(
    "Preview notice.\n\nNext line.\n\nIsn't final.",
  );
});

test("keeps the archived page if its introduction cannot be shown exactly", () => {
  for (const [from, to] of [
    ["WIDGETS", '<a href="https://example.org">WIDGETS</a>'],
    ["WIDGETS", '<span id="notice">WIDGETS</span>'],
    ["DOCUMENTATION ", "DOCUMENTATION: "],
  ]) {
    const page = prepareDoc(
      { html: html.replace(from, to), module },
      doc,
      true,
    );
    expect(page.module).toBeUndefined();
    expect(page.fallbackReason).toBe("changed introduction");
  }
});

test("an unexpected error only costs its own page", () => {
  using spy = spyOn(renderer, "renderModuleHtml").mockImplementation(() => {
    throw new TypeError("new format");
  });
  const page = prepareDoc({ html, module }, doc, false);
  expect(spy).toHaveBeenCalled();
  expect(page.module).toBeUndefined();
  expect(page.fallbackReason).toBe("unexpected TypeError: new format");
});

test("an empty default passes the checks in both formats", () => {
  const extra = {
    name: "Extra",
    nodes_as_table: true,
    nodes: [
      { name: "a", type: "String", default: "", description: ["Text."] },
      { name: "b", type: "String", default: "x", description: ["More."] },
    ],
  };
  const page = prepareDoc(
    { html, module: toModule({ name: "Widgets", nodes: [...nodes, extra] }) },
    doc,
    true,
  );
  expect(page.fallbackReason).toBeUndefined();
  expect(page.module).toBeDefined();
});

test("shows a caption in a table that only had names", () => {
  for (const key of ["description_title", "nodes_title", "examples_title"]) {
    const { html } = render([
      {
        name: "Names",
        nodes_as_table: true,
        nodes: [{ name: "a", [key]: "A new warning" }, { name: "b" }],
      },
    ]);
    expect(html).toContain("A new warning");
  }
});

test("a wrong version stamp is fine, but a malformed one is not", () => {
  const prepare = (version?: unknown) =>
    prepareDoc(
      { html, module: toModule({ name: "Widgets", version, nodes }) },
      doc,
      true,
    );
  for (const version of [undefined, doc.minor, "1.26.70"])
    expect(prepare(version).module).toBeDefined();
  for (const version of [null, false, 0, [doc.minor]]) {
    const page = prepare(version);
    expect(page.module).toBeUndefined();
    expect(page.fallbackReason).toBeTruthy();
  }
});

const outlineOf = (output: string) =>
  Array.from(
    output.matchAll(/<h([1-6])[^>]*>(.*?)(?:<a [^>]*>#<\/a>)?<\/h\1>/g),
    ([, level, text]) => `${level} ${text.replace(/<[^>]*>/g, "")}`,
  );

test("gives both formats the same outline, with one page title", () => {
  const page = prepareDoc({ html, module }, doc, true);
  const getOutline = (owned: (owner: string, name: string) => string) => [
    "1 Widgets",
    "2 Parts",
    "3 dial",
    "4 " + owned("dial", "speed"),
    "4 " + owned("dial", "size"),
    "3 lever",
    "4 " + owned("lever", "speed"),
    "3 switch",
    "4 " + owned("switch", "speed"),
    "2 Usage",
  ];
  expect(outlineOf(getHtml(page))).toEqual(getOutline((_, name) => name));
  expect(outlineOf(Bun.markdown.html(page.markdown!))).toEqual(
    getOutline((owner, name) => `${owner} &gt; ${name}`).toSpliced(
      5,
      0,
      "4 dial &gt; Examples",
    ),
  );
});

test("only a sole node named like the page becomes the page", () => {
  const items: DocNode = {
    name: "Items",
    description: ["About items."],
    nodes_title: "All items",
    examples: [{ text: ["sample"] }],
  };
  const outline = (name: string, nodes: DocNode[]) => {
    const { page, roots } = createOutline(name, nodes);
    return [page.name, page.level, roots.map((node) => node.name)];
  };
  expect(outline("Item", [items])).toEqual(["Items", 1, ["Items"]]);
  expect(outline("Item", [{ name: "Overview" }])).toEqual([
    "Item",
    1,
    ["Overview"],
  ]);
  expect(outline("Item", [items, usage])).toEqual([
    "Item",
    1,
    ["Items", "Usage"],
  ]);
  expect(outline("Item", [{ nodes: [items] }])).toEqual([
    "Item",
    1,
    [undefined],
  ]);

  const { page } = createOutline("Item", [items]);
  const output = renderModuleHtml({
    page,
    notices: [],
  });
  expect(outlineOf(output)).toEqual(["1 Items"]);
  for (const text of ["About items.", "All items", "sample"])
    expect(output).toContain(text);
});

test("only drops the title that the generator adds", () => {
  const introduce = (title: string) => {
    const { generatedTitle, notices } = createModel(
      createOutline("Client Biomes", []),
      {
        title,
        notices: ["Preview."],
        sidebar: [],
        ids: new Map(),
        reserved: [],
      },
    );
    return [generatedTitle, ...notices];
  };
  expect(introduce("CLIENT BIOMES DOCUMENTATION Version: 1.2.3.4")).toEqual([
    "CLIENT BIOMES DOCUMENTATION",
    "Version: 1.2.3.4",
    "Preview.",
  ]);
  for (const title of [
    "LEGACY DOCUMENTATION",
    "CLIENT BIOMES DOCUMENTATION_EXTRA",
    "Biomes are changing",
  ])
    expect(introduce(title)).toEqual(["", title, "Preview."]);
});

test("lets readers close components, but not groups or single fields", () => {
  const { page } = render([
    parts,
    {
      name: "Group",
      nodes: [{ ...part("area_attack"), nodes: [part("nested", "deep")] }],
    },
    { name: "Prose", description: ["Text."] },
    { ...part("Registry", "row"), table_name_title: "Tag" },
    {
      name: "Goals",
      nodes: [
        { name: "minecraft:behavior.barter", description: ["Barters."] },
        part("minecraft:behavior.beg", "items"),
        { name: "minecraft:behavior.empty" },
      ],
    },
  ]);
  const names = byClass("module-disclosure", page).map((details) =>
    DomUtils.textContent(details.children[0]),
  );
  expect(names).toEqual([
    "dial#",
    "lever#",
    "switch#",
    "area_attack#",
    "minecraft:behavior.barter#",
    "minecraft:behavior.beg#",
  ]);
});

test("chooses layouts from the data, not from names", () => {
  const layout = (node: DocNode) =>
    createOutline("Test", [node]).roots[0].layout;
  expect(layout(parts)).toBe("definitions");
  expect(layout(part("x", "a", "b"))).toBe("fields");
  const labels: DocNode[] = [
    { table_name_title: "Identifier" },
    { table_type_title: "ID" },
  ];
  for (const label of labels)
    expect(layout({ ...part("x", "a", "b"), ...label })).toBe("table");
  expect(
    layout({ name: "x", nodes_as_table: true, nodes: [{ name: "a" }] }),
  ).toBe("table");
  expect(
    layout({
      ...part("x", "a", "b", "c"),
      nodes: [part("y", "a"), field("b")],
    }),
  ).toBe("fields");
  expect(layout({ ...parts, nodes: [...parts.nodes!, { type: "x" }] })).toBe(
    "table",
  );
  const values = { name: "op", nodes_as_table: true, nodes: [{ name: "<" }] };
  const [owner] = createOutline("Test", [
    { name: "x", nodes_as_table: true, nodes: [values, field("b")] },
  ]).roots;
  expect(owner.layout).toBe("fields");
  expect(owner.nodes![0].layout).toBe("table");
});

test("allocates targets around existing ones", () => {
  const { model, html } = render(
    [parts, { ...parts, name: "More parts" }],
    ["module.Parts.dial.speed"],
  );
  const ids = Array.from(html.matchAll(/ id="([^"]*)"/g), ([, id]) => id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).not.toContain("module.Parts.dial.speed");
  const [first, more] = model.page.nodes!;
  expect(first.nodes![0].nodes![0].id).toBe("module.Parts.dial.speed-2");
  expect(more.id).toBe("module.More-parts");
  expect(more.nodes![0].id).toBe("module.More-parts.dial");
});

test("names new targets by their owner, whatever surrounds them", () => {
  const targets = (node: DocNode) => {
    const ids: Record<string, string | undefined> = {};
    for (const { name, id } of render([node]).model.page.nodes![0].nodes!)
      if (name) ids[name] = id;
    return ids;
  };
  const list = part("Set", "a", "b");
  const expected = { a: "module.Set.a", b: "module.Set.b" };
  expect(targets(list)).toEqual(expected);
  expect(
    targets({ ...list, nodes: [...list.nodes!, { type: "Integer" }] }),
  ).toEqual(expected);
  const owners = ["x", "y", "z"].map((name) => part(name, "p"));
  const group = { ...list, nodes: [...owners, ...list.nodes!] };
  expect(createOutline("Test", [group]).roots[0].layout).toBe("definitions");
  expect(targets(group)).toMatchObject(expected);
});

test("keeps query names as headings with permalinks in their table", () => {
  const page = `<h1>MOLANG DOCUMENTATION </h1>
<h2><p id="Index">Index</p></h2>
<table><tr> <th><a href="#Queries">Queries</a></th> </tr></table>
<a href="#Index">Back to top</a>
<h1><p id="Queries">Queries</p></h1>
<table><tr> <th>Name</th> <th>Description</th> </tr>
<tr><td>query.any</td><td>First.</br></td></tr>
<tr><td>other</td><td>Second.</br></td></tr>
</table>
${back}`;
  const result = prepareDoc(
    {
      html: page,
      module: toModule({
        name: "Molang",
        nodes: [
          {
            name: "Queries",
            nodes_as_table: true,
            table_name_title: "Name",
            table_description_title: "Description",
            nodes: [
              { name: "query.any", description: ["First."] },
              { name: "other", description: ["Second."] },
            ],
          },
        ],
      }),
    },
    { ...doc, file: "Molang" },
    true,
  );
  expect(result.fallbackReason).toBeUndefined();
  const [heading] = DomUtils.getElementsByTagName(
    "h3",
    parseDocument(getHtml(result)),
  );
  expect(heading.attribs.id).toBe("query.any");
  expect(DomUtils.textContent(heading)).toBe("query.any#");
  expect(getHtml(result)).toContain("<tr><td>other</td>");
  expect(result.markdown).toContain("| query.any |");
});

test("shows source labels that a converted table would otherwise lose", () => {
  const shown = (node: DocNode) => DomUtils.textContent(render([node]).page);
  expect(shown(parts)).toContain("Columns: Part, Description");
  const labelled = shown({
    ...parts,
    table_name_title: "Name",
    table_type_title: "Kind",
    table_default_title: "Required?",
    nodes: parts.nodes!.map((n) => ({ ...n, type: "Object", default: "No" })),
  });
  expect(labelled).not.toContain("Columns: Name, Kind");
  expect(labelled).toContain("Kind Object");
  expect(labelled).toContain("Required? No");
});

test("keeps every example exact and separate, inside its definition", () => {
  const { page } = render([parts]);
  const component = byClass("module-component", page)[0];
  const examples = DomUtils.getElementsByClassName("module-example", component);
  const source = ["{", '\t"a": "<b>"', "", "}"].join("\n");
  expect(examples.map(sourceOf)).toEqual([source, "same", "same"]);
});

test("groups runs of unnamed one-line examples without changing them", () => {
  const texts = [["Any of:"], ["\ta "], ["<b>"], ["{", "}"], ["alone"]];
  const examples = [
    ...texts.map((text) => ({ text })),
    { name: "Named", text: ["x"] },
    { text: ["y"] },
  ];
  const { page } = render([{ name: "Values", examples }]);
  const lists = byClass("module-examples", page);
  expect(lists).toHaveLength(1);
  const items = lists[0].children as typeof lists;
  expect(items.map(sourceOf)).toEqual(["Any of:", "\ta ", "<b>"]);

  const all = byClass("module-example", page);
  expect(all.map(sourceOf)).toEqual(
    examples.map(({ text }) => text.join("\n")),
  );
  for (const example of all) {
    expect(DomUtils.getElementsByTagName("button", example)).toHaveLength(1);
  }
});

test("keeps description fences verbatim", () => {
  const fence = "\n\t<x>\n---\n\n\ty";
  const { page, html } = render([
    { description: ["Before", "```", ...fence.split("\n"), "```", "<i>after"] },
  ]);
  const [example] = byClass("module-example", page);
  expect(sourceOf(example)).toBe(fence);
  expect(html).toContain("<p>&lt;i&gt;after</p>");
});

test("splits prose from code without losing lines", () => {
  expect(descriptionParts(["a", "", "```", "\tb", "", "```", " c"])).toEqual([
    { kind: "text", text: "a" },
    { kind: "text", text: "" },
    { kind: "code", text: "\tb\n" },
    { kind: "text", text: " c" },
  ]);
  expect(() => descriptionParts(["```", "a"])).toThrow("unclosed");
});

test("rejects fences it cannot represent instead of moving prose into code", () => {
  const labelled = ["```json", '{"a":1}', "```", "PROSE between."];
  const twice = [...labelled, "```json", '{"b":2}', "```"];
  for (const lines of [twice, labelled, ["```", "a", "```json", "b", "```"]])
    expect(() => descriptionParts(lines)).toThrow("unsupported");
  expect(descriptionParts(["```json", "a"])).toEqual([
    { kind: "text", text: "```json" },
    { kind: "text", text: "a" },
  ]);
  const described = toModule({
    name: "Widgets",
    nodes: [...nodes, { name: "New", description: twice }],
  });
  const page = prepareDoc({ html, module: described }, doc, true);
  expect(page.fallbackReason).toStartWith("unsupported description fence");
  expect(descriptionParts(["Use ```x``` here", "```x``` first"])).toEqual([
    { kind: "text", text: "Use ```x``` here" },
    { kind: "text", text: "```x``` first" },
  ]);
  const { page: output } = render([{ examples: [{ text: twice }] }]);
  expect(byClass("module-example", output).map(sourceOf)).toEqual([
    twice.join("\n"),
  ]);
});

test("adds new top-level sections in order, away from the page's own IDs", () => {
  const added: DocNode[] = [
    { name: "version", nodes: [{ name: "Child" }] },
    ...nodes,
    { name: "sidebar-toggle" },
    { ...parts, name: "More" },
  ];
  const page = prepareDoc(
    { html, module: toModule({ name: "Widgets", nodes: added }) },
    doc,
    true,
  );
  expect(page.fallbackReason).toBeUndefined();
  expect(
    page.sidebar.map(({ header, elements }) => [
      header.id,
      ...elements.map(({ id }) => id),
    ]),
  ).toEqual([
    ["module.version", "module.version.Child"],
    ["Widgets"],
    ["Parts", "Parts.dial", "Parts.lever", "Parts.switch"],
    ["Usage"],
    ["module.sidebar-toggle"],
    [
      "module.More",
      "module.More.dial",
      "module.More.lever",
      "module.More.switch",
    ],
  ]);
  for (const id of ["version", "sidebar-toggle"]) {
    expect(getHtml(page)).not.toContain(`id="${id}"`);
    expect(getHtml(page)).toContain(`id="module.${id}"`);
    expect(page.markdown).toContain(`## ${id}\n`);
  }
});

test("shows inline code in prose without changing its text", () => {
  const inline = (output: string) =>
    byClass("module-value", parseDocument(output));
  const sources = [
    "query.is_item_equipped('main_hand') > 0.5 ? \"a\" : variable.x",
    " <img src=x onerror=alert(1)> ",
    "</code></p><script>alert('&lt;')</script>",
    '\ta\t"é😀" & \u2028 \u0007 \'unclosed',
    "a\rb",
    "/* unclosed",
    "minecraft:block",
  ];
  const { html: output, page } = render([
    { name: "Prose", description: sources.map((s) => `Use \`${s}\` <here>.`) },
    {
      ...{ name: "Registry", nodes_as_table: true, table_name_title: "Tag" },
      nodes: [{ name: "`row`", description: ["Set `1` or `true`."] }],
    },
  ]);
  const expected = [...sources, "row", "1", "true"];
  expect(inline(output).map((code) => DomUtils.textContent(code))).toEqual(
    expected,
  );
  for (const code of inline(output))
    expect(DomUtils.getElementsByTagName(() => true, code.children)).toEqual(
      [],
    );
  for (const tag of ["img", "script", "pre"])
    expect(DomUtils.getElementsByTagName(tag, page)).toHaveLength(0);

  const malformed = [
    "An `unclosed one.",
    "low to high`. Note",
    "Empty `` pair.",
    "Three ` a ` b ` c",
    "`a` and `b",
  ];
  const plain = render([
    {
      ...{ name: "x", type: "`Integer`", default: "`1`" },
      description: malformed,
    },
  ]);
  expect(inline(plain.html).map((code) => DomUtils.textContent(code))).toEqual([
    "`1`",
  ]);
  expect(
    DomUtils.getElementsByTagName("p", plain.page).map((p) =>
      DomUtils.textContent(p),
    ),
  ).toEqual(expect.arrayContaining(malformed));
});

test("shows inline code in table names without nesting it", () => {
  const names = [
    "`math.trunc(value)`",
    "`[` `]`",
    "Either `<a>` or b",
    "`unclosed",
    "plain.name",
  ];
  const cells = (rows: DocNode[]) => {
    const { html: output, page } = render([
      { name: "Names", nodes_as_table: true, nodes: rows },
    ]);
    for (const code of DomUtils.getElementsByTagName("code", page))
      for (const tag of ["code", "a"])
        expect(DomUtils.getElementsByTagName(tag, code.children)).toEqual([]);
    return Array.from(
      output.matchAll(/<tr(?: id="[^"]*")?><td>(.*?)<\/td>/g),
      ([, cell]) => cell,
    );
  };
  const text = (cell: string) => DomUtils.textContent(parseDocument(cell));
  const codes = (cell: string) =>
    byClass("module-value", parseDocument(cell)).map((code) =>
      DomUtils.textContent(code),
    );

  const simple = cells(names.map((name) => ({ name, description: ["x"] })));
  expect(simple.map(text)).toEqual([
    "math.trunc(value)",
    "[ ]",
    "Either <a> or b",
    "`unclosed",
    "plain.name",
  ]);
  expect(simple.map(codes)).toEqual([
    ["math.trunc(value)"],
    ["[", "]"],
    ["<a>"],
    [],
    [],
  ]);

  const linked = cells([
    ...names.map((name) => ({ name, nodes: [{ name: "child" }] })),
    { description: ["x"] },
  ]).slice(0, names.length);
  expect(linked.map(text)).toEqual(simple.map((cell) => text(cell) + "#"));
  expect(linked.map(codes)).toEqual(simple.map(codes));
});

test("links only unambiguous schema objects and the page's own filter guide", () => {
  const shape = { name: "Box", description: ["Shape."] };
  const doc = [
    { name: "Filters", description: ["Test criteria."] },
    {
      name: "Usage",
      nodes_as_table: true,
      nodes: [
        { name: "target", type: "Minecraft Filter" },
        { name: "box", type: "Object of type Box" },
      ],
    },
  ];
  const links = (nodes: DocNode[]) =>
    byClass(
      "module-type-link",
      render([...doc, { name: "Schema", nodes }]).page,
    ).map((a) => a.attribs.href);
  expect(links([shape])).toEqual(["#module.Filters", "#module.Schema.Box"]);
  expect(links([shape, shape])).toEqual(["#module.Filters"]);
});
