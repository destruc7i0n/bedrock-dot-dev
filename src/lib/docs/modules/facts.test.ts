import { expect, spyOn, test } from "bun:test";

import { parseDocument } from "../html/parse";
import { buildSidebar } from "../html/sidebar";
import { prepareDoc } from "../process";
import { matchArchive } from "./archive";
import { assertCoverage } from "./coverage";
import * as enrichment from "./enrich";
import { ModuleError, readModule } from "./input";
import { renderModuleMarkdown } from "./markdown";
import { createModel, createOutline, type ModuleNode } from "./model";
import { getHtml, renderModuleHtml } from "./render";

const doc = { major: "1.26.0.0", minor: "1.26.70.3", file: "Widgets" };
const back = `<a href="#Index">Back to top</a><br><br>\n`;
const html = `<h1>WIDGETS DOCUMENTATION </h1>
<h2><p id="Index">Index</p></h2>
<table><tr> <th><a href="#States">States</a></th> </tr>
<tr> <th><a href="#Names">Names</a></th> </tr>
<tr> <th><a href="#Usage">Usage</a></th> </tr></table>
<a href="#Index">Back to top</a>
<h1><p id="States">States</p></h1>
<table><tr> <th>State</th> <th>Description</th> </tr>
<tr><td>open_(bit)</td><td>Is it open?</br></td></tr>
<tr><td>axis</td><td>The axis.</br></td></tr>
</table>
${back}<h1><p id="Names">Names</p></h1>
<table><tr> <th>Name</th> </tr>
<tr><td>gate</td></tr>
<tr><td>pillar</td></tr>
<tr><td>stone</td></tr>
</table>
${back}<h1><p id="Usage">Usage</p></h1>
Read me.</br>
${back}`;
const nodes = [
  {
    name: "States",
    nodes_as_table: true,
    table_name_title: "State",
    table_description_title: "Description",
    nodes: [
      { name: "open_(bit)", description: ["Is it open?"] },
      { name: "axis", description: ["The axis."] },
    ],
  },
  {
    name: "Names",
    nodes_as_table: true,
    table_name_title: "Name",
    nodes: [{ name: "gate" }, { name: "pillar" }, { name: "stone" }],
  },
  { name: "Usage", description: ["Read me."] },
];
const module = JSON.stringify({ name: "Widgets", nodes });

const hostile = "`<b>`|*x*";
function enrich(page: ModuleNode) {
  const [states, names, usage] = page.nodes!;
  states.nodes![0].id = "States.open_(bit)";
  states.nodes![1].id = "States.axis";
  states.nodes![1].facts = [
    { label: "Allowed values", values: ["x", hostile] },
    { label: "Returns", values: ["float"] },
  ];
  names.columns!.push({ key: "description", label: "States (vanilla)" });
  const [gate, pillar] = names.nodes!;
  gate.facts = [
    { label: "open_(bit)", values: [], target: "States.open_(bit)" },
    { label: "axis", values: [], target: "States.axis" },
  ];
  pillar.facts = [{ label: "pillar_axis", values: ["x", "y"] }];
  usage.facts = [{ label: "<i>Context", values: ["any"] }];
}

function build(edit: (page: ModuleNode) => void = enrich) {
  const parsed = parseDocument(html, doc.file);
  const outline = createOutline(doc.file, readModule(module, doc));
  const targets = parsed.edits.filter((edit) => "id" in edit);
  const [index, title] = targets.filter(({ kind }) => kind === "heading");
  const sidebar = buildSidebar(parsed);
  const ids = matchArchive(parsed, title.start, outline.roots);
  const model = createModel(outline, {
    title: "WIDGETS DOCUMENTATION",
    notices: [],
    sidebar,
    ids,
    reserved: targets.map(({ id }) => id),
  });
  edit(model.page);
  const output = {
    html: renderModuleHtml(model),
    markdown: renderModuleMarkdown(model),
  };
  const check = (changes: Partial<typeof output> = {}) => {
    const { html, markdown } = { ...output, ...changes };
    assertCoverage(
      { parsed, index, title, sidebar },
      model,
      ids,
      html,
      markdown,
    );
  };
  return { ...output, check };
}

type Output = "html" | "markdown";
const tampered: [string, Output, string, string][] = [
  [
    "a missing fact",
    "html",
    '<span>Returns <code class="module-value">float</code></span>',
    "",
  ],
  ["a missing fact", "markdown", "<br>Returns: `float`", ""],
  [
    "a changed value",
    "html",
    '<code class="module-value">y</code>',
    '<code class="module-value">z</code>',
  ],
  ["a changed value", "markdown", "`x`, `y`", "`x`, `z`"],
  ["unescaped values", "html", "&lt;b&gt;", "<b>"],
  [
    "facts on another row",
    "html",
    '<div class="module-facts"><span>pillar_axis <code class="module-value">x</code>, <code class="module-value">y</code></span></div></td></tr><tr><td>stone</td><td>',
    '</td></tr><tr><td>stone</td><td><div class="module-facts"><span>pillar_axis <code class="module-value">x</code>, <code class="module-value">y</code></span></div>',
  ],
  [
    "facts on another row",
    "markdown",
    "pillar_axis: `x`, `y` |\n| stone | ",
    "|\n| stone | pillar_axis: `x`, `y`",
  ],
  [
    "a changed target",
    "html",
    'href="#States.axis" data-astro-reload="">axis</a></span>',
    'href="#Usage" data-astro-reload="">axis</a></span>',
  ],
  [
    "an external link",
    "html",
    '<a href="#States.open_(bit)" data',
    '<a href="https://example.com" data',
  ],
  [
    "a missing link",
    "html",
    '<a href="#States.axis" data-astro-reload="">axis</a></span>',
    "axis</span>",
  ],
  ["a link in prose", "html", "Read me.", '<a href="#Usage">Read me.</a>'],
  ["a link in prose", "markdown", "Read me.", "[Read me.](#Usage)"],
  [
    "a link in a name",
    "html",
    "<td>stone</td>",
    '<td><a href="#States.axis">stone</a></td>',
  ],
  [
    "a permalink as a link",
    "markdown",
    "Read me.",
    '<a class="hash-link" href="#Usage"></a>Read me.',
  ],
];
for (const [name, format, from, to] of tampered)
  test(`rejects ${format} with ${name}`, () => {
    const { check, ...output } = build();
    const changed = output[format].replace(from, to);
    expect(changed).not.toBe(output[format]);
    expect(() => check({ [format]: changed })).toThrow(ModuleError);
  });

test("entities link to the file they are defined in", () => {
  const { html, check } = build(({ nodes }) => {
    const values = ["minecraft:cow", "minecraft:cod"];
    const files = {
      root: "https://example.com",
      paths: ["entities/cow.json", "entities/fish.json"],
    };
    nodes![2].facts = [{ label: "Used by", values, files }];
  });
  check();
  expect(html).toContain('href="https://example.com/entities/cow.json"');
  expect(html).toContain('href="https://example.com/entities/fish.json"');
  const changed = html.replace("cow.json", "pig.json");
  expect(() => check({ html: changed })).toThrow(ModuleError);
});

test("rejects facts that cannot be shown", () => {
  const cases: Record<string, (page: ModuleNode) => void> = {
    "broken link": ({ nodes }) => {
      nodes![2].facts = [{ label: "x", values: [], target: "missing" }];
    },
    "blank fact": ({ nodes }) => {
      nodes![2].facts = [{ label: "x", values: [""] }];
    },
    "description without a column": ({ nodes }) => {
      nodes![1].nodes![0].facts = [{ label: "x", values: [] }];
    },
  };
  for (const [reason, edit] of Object.entries(cases))
    expect(() => build(edit).check()).toThrow(reason);
});

function prepare(edit: (page: ModuleNode) => void, source = html) {
  using enrichModule = spyOn(enrichment, "enrichModule");
  enrichModule.mockImplementation(edit);
  const input = { html: source, module, metadata: { blocks: "{}" } };
  const page = prepareDoc(input, doc, true);
  return { page, enriched: enrichModule.mock.calls.length > 0 };
}

test("adds facts to a verified page", () => {
  const { page } = prepare(enrich);
  expect(page.module).toBeDefined();
  expect(getHtml(page)).toContain("module-facts");
  expect(page.markdown).toContain("pillar_axis: `x`, `y`");
  expect(page.fallbackReason).toBeUndefined();
});

test("keeps the original module page if its optional data fails", () => {
  const plain = prepareDoc({ html, module }, doc, true);
  expect(plain.module).toBeDefined();
  const failures: ((page: ModuleNode) => void)[] = [
    (page) => {
      enrich(page);
      page.nodes![1].nodes![0].facts![0].target = "missing";
    },
    () => {
      throw new TypeError("unexpected data");
    },
  ];
  for (const edit of failures) {
    const { fallbackReason, ...page } = prepare(edit).page;
    expect(page).toEqual(plain);
    expect(fallbackReason).toStartWith("without metadata, ");
  }
});

test("never reads optional data for a module that differs", () => {
  const source = html.replace("Read me.", "Other text.");
  const { page, enriched } = prepare(enrich, source);
  expect(page.module).toBeUndefined();
  expect(page.fallbackReason).toBeTruthy();
  expect(enriched).toBe(false);
});
