import { expect, test } from "bun:test";
import { DomUtils, parseDocument } from "htmlparser2";

import { componentSections } from "./components";
import { renderModuleMarkdown } from "./markdown";
import { createModel, type ModuleNode } from "./model";
import { checkOutput } from "./output";
import { renderModuleHtml } from "./render";

const doc = { major: "1.26.0.0", minor: "1.26.70.3", file: "Item" };
const data = {
  schemas: {
    "minecraft:food": {
      type: "object",
      required: ["nutrition"],
      properties: {
        nutrition: { type: "integer", minimum: 0, default: 0 },
        saturation_modifier: {
          type: "number",
          default: Math.fround(0.6),
          "x-underlying-type": "float",
        },
        can_always_eat: { type: "boolean", default: false },
      },
    },
  },
  vanilla: {
    "minecraft:food": {
      example: { identifier: "minecraft:apple", value: { nutrition: 4 } },
    },
  },
};

function render(page: ModuleNode, supplements: ModuleNode[]) {
  return createModel(
    { page, roots: [page] },
    {
      title: "ITEM DOCUMENTATION",
      sidebar: [],
      ids: new Map(),
      reserved: ["Index"],
      notices: [],
      supplements,
    },
  );
}

function renderBoth(model: ReturnType<typeof render>) {
  const html = renderModuleHtml(model);
  const md = renderModuleMarkdown(model);
  checkOutput(model, html, false);
  checkOutput(model, md, true);
  return { html, md };
}

test("the item schema, vanilla fragment and field links survive both formats", () => {
  const page = { name: "Items", level: 1 };
  const model = render(page, componentSections(page, doc, data));
  const { html, md } = renderBoth(model);
  expect(model.sidebar.at(-1)?.elements[0].fields?.map((f) => f.title)).toEqual(
    ["nutrition", "saturation_modifier", "can_always_eat"],
  );
  for (const word of [
    "Required",
    "Minimum",
    "false",
    "0.6",
    "minecraft:apple",
  ]) {
    expect(html).toContain(word);
    expect(md).toContain(word);
  }
  expect(md).toContain('"nutrition": 4');
  expect(html).not.toContain("0.600000023");
});

test("supplemental defaults never suppress the original column labels", () => {
  const existing: ModuleNode = {
    name: "minecraft:food",
    level: 3,
    layout: "fields",
    columns: [{ key: "default", label: "Default Value" }],
    nodes: [
      {
        name: "nutrition",
        level: 4,
        type: "integer",
        description: ["Original"],
      },
    ],
  };
  const page: ModuleNode = {
    name: "Items",
    level: 1,
    nodes: [{ name: "Components", level: 2, nodes: [existing] }],
  };
  const groups = componentSections(page, doc, data);
  expect(groups).toEqual([]);
  expect(existing.nodes?.[0].description).toEqual(["Original"]);
  expect(existing.nodes?.[0].default).toBeUndefined();
  expect(renderModuleHtml(render(page, groups))).toContain(
    "Columns: Default Value",
  );
});

test("a named array item links to one definition, even when recursive", () => {
  const page = { name: "Items", level: 1 };
  const array = { type: "array", items: "Ammunition" };
  const raw = {
    ...data,
    schemas: {
      "minecraft:shooter": { properties: { ammunition: array, other: array } },
    },
    types: {
      Ammunition: {
        type: "object",
        properties: { item: { type: "string" }, children: array },
        required: ["item"],
      },
    },
  };
  const model = render(page, componentSections(page, doc, raw));
  const { html, md } = renderBoth(model);
  const root = parseDocument(html);
  const id = "module.Referenced-Types.Ammunition";
  expect(
    DomUtils.findAll((element) => element.attribs.id === id, root.children),
  ).toHaveLength(1);
  const references = DomUtils.getElementsByTagName("a", root.children).filter(
    (link) =>
      link.attribs.href === "#" + id &&
      DomUtils.textContent(link) === "array of Ammunition",
  );
  expect(references).toHaveLength(3);
  expect(md).toContain(
    "[`array of Ammunition`](#module.Referenced-Types.Ammunition)",
  );
  expect(() =>
    checkOutput(
      model,
      html.replace(
        'href="#module.Referenced-Types.Ammunition"',
        'href="#Index"',
      ),
      false,
    ),
  ).toThrow();
});
