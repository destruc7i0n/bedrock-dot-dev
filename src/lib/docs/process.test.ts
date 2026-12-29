import { expect, test } from "bun:test";
import { DomUtils, parseDocument } from "htmlparser2";

import { processDoc } from "./process";
import { readDocSource } from "./read";

const entities = { major: "1.26.0.0", minor: "1.26.70.3", file: "Entities" };
const molang = { ...entities, file: "Molang" };

test("Entities 1.26.70.3 lists each component once despite the empty Attributes section", async () => {
  const { sidebar } = processDoc(await readDocSource(entities), entities);
  const ids = sidebar
    .filter(({ header }) =>
      ["Components", "Properties", "ID Lists"].includes(header.title),
    )
    .flatMap(({ elements }) => elements.map((item) => item.id));
  expect(ids).toHaveLength(165);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain("minecraft:ageable");
});

test("a section without a table cannot borrow a sibling's rows", () => {
  const source = `
    <h2><p id="Attributes">Attributes</p></h2>
    <h2><p id="Other">Other</p></h2>
    <table><tr><td>minecraft:unrelated</td></tr></table>`;
  const { sidebar, html } = processDoc(source, entities);
  expect(sidebar).toEqual([]);
  expect(html).toContain("minecraft:unrelated");
});

test("legacy goal IDs from the index survive merging with the summary table", async () => {
  const legacy = { ...entities, major: "1.16.0.0", minor: "1.16.0.58" };
  const { sidebar } = processDoc(await readDocSource(legacy), legacy);
  const groups = sidebar.filter((group) => group.header.id === "AI Goals");
  expect(groups).toHaveLength(1);
  const ids = groups[0].elements.map((item) => item.id);
  expect(ids).toContain("minecraft.behavior.hide");
  expect(ids).toContain("minecraft:behavior.panic");
});

test("nested cells keep headings and code without contributing component IDs", () => {
  const source = `
    <h2><p id="Components">Components</p></h2>
    <table><tr>
      <td><b>minecraft:attack</b></td>
      <td>
        <h4><p id="block">Block</p></h4>
        <textarea>none</textarea>
        <table><tr><td>minecraft:nested</td></tr></table>
      </td>
    </tr></table>`;
  const { sidebar, html } = processDoc(source, entities);
  expect(sidebar[0].elements.map((item) => item.id)).toEqual([
    "minecraft:attack",
  ]);
  const page = parseDocument(html);
  expect(DomUtils.getElementById("block", page)?.name).toBe("h4");
  expect(
    DomUtils.getElementsByTagName("pre", page).map((el) =>
      DomUtils.textContent(el),
    ),
  ).toEqual(["none"]);
});

test("multiline Schemas title is separate from the first section", async () => {
  const schemas = { major: "1.21.0.0", minor: "1.21.110.21", file: "Schemas" };
  const { title, headings } = processDoc(await readDocSource(schemas), schemas);
  expect(title).toEqual({ title: "Schemas", version: schemas.minor });
  expect(headings.find((heading) => heading.level === 1)?.title).toBe(
    "Overview",
  );
});

for (const format of ["display", "markdown"] as const) {
  test(`MoLang ${format} keeps example parameters and anchors inside query cells`, async () => {
    const { html } = processDoc(await readDocSource(molang), molang, format);
    expect(html).toContain("loop(count, expression);");
    expect(html).toContain("for_each(variable, array, expression);");
    const query = DomUtils.getElementById(
      "query.is_alive",
      parseDocument(html),
    );
    expect(query?.name).toBe("h4");
    expect(query?.parent).toMatchObject({ name: "td" });
    expect(html).not.toContain("<p><table");
  });

  test(`MoLang ${format} distinguishes parameter names from comparisons`, () => {
    const example = "`<test> ? <if true> : <if false>` and `a < b && b > c`";
    const { html } = processDoc("<h1>Molang</h1>" + example, molang, format);
    expect(html).toContain("`test ? if true : if false` and `a < b && b > c`");
  });
}

test("incomplete JSON still gets highlighted without losing literal markup or line endings", () => {
  const code = '"scripts": {\r\n  "a": "<div>&$&"\r\n}';
  const { html } = processDoc(`<textarea>${code}</textarea>`, entities);
  const [pre] = DomUtils.getElementsByTagName("pre", parseDocument(html));
  expect(DomUtils.textContent(pre)).toBe(code);
  expect(DomUtils.getElementsByTagName("span", pre).length).toBeGreaterThan(0);
  expect(DomUtils.getElementsByTagName("div", pre)).toHaveLength(0);
});

test("Markdown strips presentation attributes without modifying literal code", () => {
  const source =
    '<h1>Intro</h1><div style="color:red">hello</div><textarea>style="blue"</textarea>';
  const { html } = processDoc(source, entities, "markdown");
  expect(html).toContain("<div>hello</div>");
  expect(html).toContain('```json\nstyle="blue"\n```');
});

test("empty headings do not split an animation description from its example caption", async () => {
  const doc = { ...entities, file: "Animations" };
  const { html } = processDoc(await readDocSource(doc), doc);
  const paragraphs = DomUtils.getElementsByTagName("p", parseDocument(html));
  const intro = paragraphs
    .map((p) => DomUtils.textContent(p))
    .find((text) => text.includes("animation_controllers folder"));
  expect(intro).toContain("Animation Controller Format:");
});

test("legacy highlighted JavaScript is decoded once and rendered as one code block", () => {
  const source =
    '<pre class="language-javascript"><span class="token keyword">const</span> a = "&lt;b&gt;";</pre>';
  const { html } = processDoc(source, entities);
  const page = parseDocument(html);
  const blocks = DomUtils.getElementsByTagName("pre", page);
  expect(blocks).toHaveLength(1);
  expect(DomUtils.textContent(blocks[0])).toBe('const a = "<b>";');
  expect(html).toContain("--hls-keyword");
});

test("Entities 1.13 keeps components from later tables under repeated headings", async () => {
  const doc = { ...entities, major: "1.13.0.0", minor: "1.13.0.13" };
  const { sidebar, html } = processDoc(await readDocSource(doc), doc);
  const ids = sidebar
    .find((group) => group.header.title === "Components")!
    .elements.map((item) => item.id);
  expect(ids).toContain("minecraft:addrider");
  expect(ids).toContain("minecraft:angry");
  const page = parseDocument(html);
  expect(DomUtils.getElementById("minecraft:angry", page)?.name).toBe("h2");
});

test("navigation links inside a paragraph leave the following break with its text", () => {
  const source =
    '<h1>Examples</h1>First line</br><a href="#Index">Back to top</a><br><br>Second line';
  const { html } = processDoc(source, entities);
  const paragraphs = DomUtils.getElementsByTagName("p", parseDocument(html));
  expect(paragraphs).toHaveLength(1);
  expect(DomUtils.textContent(paragraphs[0])).toBe("First lineSecond line");
  expect(DomUtils.getElementsByTagName("br", paragraphs[0])).toHaveLength(2);
});

test("Markdown removes generator navigation even when the link has presentation attributes", () => {
  const source =
    '<h1>Intro</h1>First<h3 style="color:red"></h3><a href="#Index" style="color:blue">Back to top</a><br>Second';
  const { html } = processDoc(source, entities, "markdown");
  expect(html).not.toContain("<h3");
  expect(html).not.toContain("Back to top");
  expect(html).toContain("FirstSecond");
});

test("a component without a detail heading links to its summary row", async () => {
  const { html } = processDoc(await readDocSource(entities), entities);
  const page = parseDocument(html);
  for (const id of ["minecraft:npc", "minecraft:vibration_listener"]) {
    const row = DomUtils.getElementById(id, page);
    expect(row?.name).toBe("tr");
    expect(DomUtils.textContent(row!).trim().startsWith(id)).toBe(true);
  }
  expect(DomUtils.getElementById("minecraft:ageable", page)?.name).toBe("h2");
});

test("index entries target the named section, not an earlier reference or a nested row", () => {
  const source = `
    <h1>Examples</h1>
    <table>
      <tr><th><a href="#Events">Events</a></th></tr>
      <tr><td><a href="#spawn">Spawn</a></td></tr>
      <tr><td><a href="#other">Other</a></td></tr>
    </table>
    <h2 id="References">References</h2>
    <table><tr><td>spawn</td><td>Earlier mention</td></tr></table>
    <h3 id="Events">Events</h3>
    <table>
      <tr><td>spawn</td><td>Definition<table><tr><td>spawn</td></tr></table></td></tr>
      <tr><td>other</td></tr>
    </table>
    <h3 id="other">Other</h3>`;
  const { html } = processDoc(source, { ...entities, file: "Examples" });
  const page = parseDocument(html);
  const rows = DomUtils.getElementsByTagName("tr", page).filter(
    (row) => row.attribs.id,
  );
  expect(rows.map((row) => row.attribs.id)).toEqual(["spawn"]);
  expect(DomUtils.textContent(rows[0])).toContain("Definition");
  expect(DomUtils.getElementById("other", page)?.name).toBe("h3");
});

test("an empty row cannot capture a stray cell from the next table", () => {
  const source = `
    <h1>Entities</h1>
    <table><tr></tr></table>
    <h2 id="Components">Components</h2>
    <table>
      <td>minecraft:stray</td>
      <tr><td>minecraft:real</td></tr>
    </table>`;
  const { html, sidebar } = processDoc(source, entities);
  expect(sidebar[0].elements.map((item) => item.id)).toEqual([
    "minecraft:real",
  ]);
  expect(
    DomUtils.getElementById("minecraft:stray", parseDocument(html)),
  ).toBeNull();
});

test("Addons links each Blocks entry to its own heading in document order", async () => {
  const doc = { major: "1.20.0.0", minor: "1.20.0.23", file: "Addons" };
  const { html, sidebar } = processDoc(await readDocSource(doc), doc);
  const entries = sidebar.flatMap(({ header, elements }) => [
    header,
    ...elements,
  ]);
  const blocks = entries
    .filter((item) => item.title === "Blocks")
    .map((item) => item.id);
  expect(blocks).toEqual(["Blocks", "Blocks-Blocks", "Geometry-Blocks"]);
  const page = parseDocument(html);
  for (const id of blocks) {
    const heading = DomUtils.getElementById(id, page)!;
    expect(heading.name).toBe("h1");
    expect(DomUtils.getElementsByTagName("a", heading)[0].attribs.href).toBe(
      "#" + id,
    );
  }
});

test("Entities follows the article and links to the standalone sections outside ID Lists", async () => {
  const { html, sidebar } = processDoc(await readDocSource(entities), entities);
  expect(sidebar[0].header.title).toBe("Client Entity Documentation");
  const page = parseDocument(html);
  for (const title of ["Components", "Properties", "Triggers"]) {
    const { id } = sidebar.find(
      (group) => group.header.title === title,
    )!.header;
    expect(DomUtils.getElementById(id, page)?.name).toBe("h1");
  }
});

test("suffixes leave existing deep links intact in HTML and Markdown", () => {
  const source =
    '<h1 id="Blocks">Blocks</h1><h1 id="Blocks">Blocks</h1><h1 id="Blocks-2">Other</h1>';
  for (const format of ["display", "markdown"] as const) {
    const page = parseDocument(processDoc(source, entities, format).html);
    expect(
      DomUtils.getElementsByTagName("h1", page).map((h) => h.attribs.id),
    ).toEqual(["Blocks", "Blocks-3", "Blocks-2"]);
  }
});

test("repeated index groups keep their entries in article order", () => {
  const source = `
    <table>
      <tr><th><a href="#Filters">Filters</a></th></tr>
      <tr><th><a href="#Components">Components</a></th></tr>
      <tr><td><a href="#minecraft:attack">Attack</a></td></tr>
      <tr><th><a href="#Components">Components</a></th></tr>
      <tr><td><a href="#minecraft:extra">Extra</a></td></tr>
    </table>
    <h1 id="Filters">Filters</h1>
    <h2 id="Components">Components</h2>
    <table><tr><td>minecraft:attack</td></tr></table>
    <h3 id="minecraft:extra">Extra</h3>
    <h3 id="minecraft:attack">Attack</h3>`;
  const { sidebar } = processDoc(source, entities);
  expect(sidebar.map((group) => group.header.id)).toEqual([
    "Filters",
    "Components",
  ]);
  expect(sidebar[1].elements.map((item) => item.title)).toEqual([
    "Extra",
    "Attack",
  ]);
});

test("repeated headings use their nearest parent and avoid reserved IDs", () => {
  const source = `
    <h1 id="First">First</h1><h2 id="Example">Example</h2>
    <h1 id="Second">Second</h1><h2 id="Example">Example</h2>
    <h2 id="Example">Example</h2><h1 id="Second-Example-2">Other</h1>`;
  for (const format of ["display", "markdown"] as const) {
    const page = parseDocument(processDoc(source, entities, format).html);
    expect(
      DomUtils.getElementsByTagName("h2", page).map((h) => h.attribs.id),
    ).toEqual(["Example", "Second-Example", "Second-Example-3"]);
  }
});

test("MoLang links named queries regardless of the table title", () => {
  const source = `
    <table><tr><th><a href="#Flags">Flags</a></th></tr></table>
    <h1 id="Flags">Flags</h1>
    <table>
      <tr><td>query.&lt;function name&gt;</td></tr>
      <tr><td>query.can_climb</td><td>query.other</td></tr>
      <tr><td>query.spellcolor.b</td></tr>
    </table>`;
  const { html } = processDoc(source, molang);
  const page = parseDocument(html);
  const links = DomUtils.getElementsByTagName("h4", page).map(
    (h) => DomUtils.getElementsByTagName("a", h)[0].attribs.href,
  );
  expect(links).toEqual(["#query.can_climb", "#query.spellcolor.b"]);
});

test.each(["h1", "h2"])(
  "a standalone group and an earlier %s child can share a title",
  (level) => {
    const source = `
    <table>
      <tr><th><a href="#Biomes">Biomes</a></th></tr>
      <tr><th><a href="#Stack">Stack</a></th></tr>
      <tr><td><a href="#Biomes">Biomes</a></td></tr>
    </table>
    <h1 id="Stack">Stack</h1>
    <${level} id="Biomes">Biomes</${level}>
    <h1 id="Biomes">Biomes</h1>`;
    const { sidebar } = processDoc(source, { ...entities, file: "Fogs" });
    expect(sidebar[0].elements[0].id).toBe("Biomes");
    expect(sidebar[1].header.id).toBe("Fogs-Biomes");
  },
);

test("a removed index cannot claim a query's permalink", () => {
  const { html, sidebar } = processDoc(
    `
    <table>
      <tr><th><a href="#Queries">Queries</a></th></tr>
      <tr><td><a href="#query.foo">query.foo</a></td></tr>
    </table>
    <h1 id="Queries">Queries</h1>
    <table><tr><td>query.foo</td></tr></table>`,
    molang,
  );
  expect(sidebar[0].elements[0].id).toBe("query.foo");
  expect(html).toContain('<h4 id="query.foo">');
});

test("a query table with cross-references is not an index", () => {
  const source =
    '<table><tr><td>query.foo</td><td><a href="#more">More</a></td></tr></table>';
  const { html } = processDoc(source, molang);
  expect(html).toContain('<h4 id="query.foo">');
  expect(html).toContain('<a href="#more">More</a>');
});

test("existing row IDs stay addressable without duplicating a query permalink", () => {
  const row = (name: string) =>
    `<table><tr id="${name}"><td>${name}</td></tr></table>`;
  const { sidebar, html } = processDoc(
    '<h2 id="Components">Components</h2>' + row("minecraft:foo"),
    entities,
  );
  expect(sidebar[0].elements[0].id).toBe("minecraft:foo");
  expect(html).toContain('<tr id="minecraft:foo">');
  const query = processDoc(row("query.foo"), molang).html;
  expect(query.split('id="query.foo"')).toHaveLength(2);
  expect(query).toContain('href="#query.foo"');
});

test("standalone anchors remain sidebar targets", () => {
  const source =
    '<table><tr><th><a href="#intro">Intro</a></th></tr></table><a id="intro"></a>';
  const { sidebar, html } = processDoc(source, entities);
  expect(sidebar[0].header.id).toBe("intro");
  expect(html).toContain('<a id="intro"></a>');
});

test("every section defining a component links its own heading", async () => {
  const doc = { ...entities, major: "1.20.0.0", minor: "1.20.80.5" };
  const { sidebar } = processDoc(await readDocSource(doc), doc);
  const links = sidebar.flatMap(({ header, elements }) =>
    elements
      .filter((item) => item.title === "minecraft:strength")
      .map((item) => [header.title, item.id]),
  );
  expect(links).toEqual([
    ["Attributes", "minecraft:strength"],
    ["Components", "Components-minecraft:strength"],
  ]);
});

test("duplicate names within a Blocks group keep both destinations", async () => {
  const doc = { major: "1.16.0.0", minor: "1.16.100.56", file: "Blocks" };
  const { sidebar } = processDoc(await readDocSource(doc), doc);
  const blocks = sidebar.find((group) => group.header.title === "Blocks")!;
  expect(
    blocks.elements
      .filter((item) => item.title === "minecraft:entity_collision")
      .map((item) => item.id),
  ).toEqual([
    "minecraft:entity_collision",
    "Blocks-minecraft:entity_collision",
  ]);
});

test("numeric fallbacks keep the original fragment and avoid whitespace and collisions", () => {
  const { html } = processDoc(
    `
    <h1 id="AI Goals">AI Goals</h1>
    <h1 id="AI Goals">AI Goals</h1>
    <h1 id="AI-Goals-2">Other</h1>`,
    entities,
  );
  const headings = DomUtils.getElementsByTagName("h1", parseDocument(html));
  expect(headings.map((h) => h.attribs.id)).toEqual([
    "AI Goals",
    "AI-Goals-3",
    "AI-Goals-2",
  ]);
});

test("spaces stay in IDs and are encoded in permalink URLs", () => {
  const source =
    '<h1 id="AI Goals">AI Goals</h1><h1 id="AI-Goals">Literal</h1>';
  const { html } = processDoc(source, entities);
  const page = parseDocument(html);
  expect(
    DomUtils.getElementsByTagName("a", page).map((link) => link.attribs.href),
  ).toEqual(["#AI%20Goals", "#AI-Goals"]);
});

test("removed index and code markup cannot claim article IDs", () => {
  const source = `<table><tr id="Blocks"><th><a href="#Blocks">Blocks</a></th></tr></table>
    <pre class="language-json"><span id="Blocks">true</span></pre>
    <h1 id="Blocks">Blocks</h1>`;
  for (const format of ["display", "markdown"] as const) {
    const { html } = processDoc(source, entities, format);
    expect(DomUtils.getElementById("Blocks", parseDocument(html))?.name).toBe(
      "h1",
    );
  }
});

test("an unanchored heading ends the previous parent", () => {
  const source =
    '<h1 id="A">A</h1><h2 id="x">x</h2><h1>B</h1><h2 id="x">x</h2>';
  expect(processDoc(source, entities).html).toContain('<h2 id="x-2">');
});

test("a query definition gets its short link before a reference", () => {
  const row = "<table><tr><td>query.foo</td></tr></table>";
  const { html } = processDoc(
    `<h1 id="Changes">Changes</h1>${row}<h1 id="List">List</h1>${row}`,
    molang,
  );
  expect(html.indexOf('id="query.foo"')).toBeGreaterThan(
    html.indexOf('id="List"'),
  );
});
