import { expect, test } from "bun:test";
import { DomUtils, parseDocument } from "htmlparser2";

import { processDoc } from "./process";
import { readDocSource } from "./read";

const entities = { major: "1.26.0.0", minor: "1.26.70.3", file: "Entities" };
const molang = { ...entities, file: "Molang" };

test("Entities 1.26.70.3 lists each component once despite the empty Attributes section", async () => {
  const { sidebar } = processDoc(await readDocSource(entities), entities);
  const ids = sidebar.Components.elements.map((item) => item.id);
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
  expect(sidebar.Components).toBeUndefined();
  expect(html).toContain("minecraft:unrelated");
});

test("legacy goal IDs from the index survive merging with the summary table", async () => {
  const legacy = { ...entities, major: "1.16.0.0", minor: "1.16.0.58" };
  const { sidebar } = processDoc(await readDocSource(legacy), legacy);
  const groups = Object.values(sidebar).filter(
    (group) => group.header.id === "AI Goals",
  );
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
  expect(sidebar.Components.elements.map((item) => item.id)).toEqual([
    "minecraft:attack",
  ]);
  const page = parseDocument(html);
  expect(DomUtils.getElementById("block", page)?.name).toBe("a");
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
    expect(query?.name).toBe(format === "display" ? "a" : "p");
    expect(query?.parent?.parent).toMatchObject({ name: "td" });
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
  const ids = sidebar.Components.elements.map((item) => item.id);
  expect(ids).toContain("minecraft:addrider");
  expect(ids).toContain("minecraft:angry");
  const page = parseDocument(html);
  expect(DomUtils.getElementById("minecraft:angry", page)?.name).toBe("a");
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
  expect(DomUtils.getElementById("minecraft:ageable", page)?.name).toBe("a");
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
  expect(DomUtils.getElementById("other", page)?.name).toBe("a");
});

test("an empty row cannot capture a stray cell from the next table", () => {
  const source = `
    <h1>Entities</h1>
    <table><tr></tr></table>
    <h2>Components</h2>
    <table>
      <td>minecraft:stray</td>
      <tr><td>minecraft:real</td></tr>
    </table>`;
  const { html, sidebar } = processDoc(source, entities);
  expect(sidebar.Components.elements.map((item) => item.id)).toEqual([
    "minecraft:real",
  ]);
  expect(
    DomUtils.getElementById("minecraft:stray", parseDocument(html)),
  ).toBeNull();
});

test("summary groups lead the sidebar and retain links from repeated index headings", () => {
  const source = `
    <h1>Entities</h1>
    <table>
      <tr><th><a href="#Filters">Filters</a></th></tr>
      <tr><th><a href="#Components">Components</a></th></tr>
      <tr><td><a href="#minecraft:attack">Attack</a></td></tr>
      <tr><th><a href="#Components">Components</a></th></tr>
      <tr><td><a href="#minecraft:extra">Extra</a></td></tr>
    </table>
    <h2>Attributes</h2>
    <table><tr><td>minecraft:attack</td></tr></table>`;
  const { sidebar } = processDoc(source, entities);
  expect(Object.keys(sidebar)).toEqual(["Components", "#Filters"]);
  expect(sidebar.Components.elements).toEqual([
    { id: "minecraft:attack", title: "Attack" },
    { id: "minecraft:extra", title: "Extra" },
  ]);
});
