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
  expect(model.sidebar.some((g) => g.header.title === "Referenced Types")).toBe(
    false,
  );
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

test("a release without the definition keeps the original type as text", () => {
  const page = { name: "Items", level: 1 };
  const input = {
    ...data,
    schemas: {
      "minecraft:shooter": {
        properties: { ammunition: { type: "array", items: "Ammunition" } },
      },
    },
  };
  const html = renderModuleHtml(
    render(page, componentSections(page, doc, input)),
  );
  expect(html).toContain("<code>array of Ammunition</code>");
  expect(html).not.toContain("module-type-link");
});

test("a schema-only field makes its owner collapsible without an example", () => {
  const barter: ModuleNode = {
    name: "minecraft:behavior.barter",
    level: 4,
    description: ["Barters."],
  };
  const page: ModuleNode = {
    name: "Entities",
    level: 1,
    nodes: [
      {
        name: "Server Entity Documentation",
        level: 2,
        nodes: [{ name: "AI Goals", level: 3, nodes: [barter] }],
      },
    ],
  };
  const input = {
    schemas: {
      "minecraft:behavior.barter": {
        properties: { control_flags: { type: "array", items: "Flags" } },
      },
    },
    types: { Flags: { type: "string", enum: ["move"] } },
  };
  const sections = componentSections(page, { ...doc, file: "Entities" }, input);
  const output = parseDocument(renderModuleHtml(render(page, sections)));
  const [disclosure] = DomUtils.getElementsByTagName("details", output);
  const shown = DomUtils.textContent(disclosure);
  expect(shown).toStartWith(barter.name!);
  expect(shown).toContain("control_flags");
});

test("a field's actual schema beats its generic Minecraft Filter label", () => {
  const fields: ModuleNode[] = ["entity_types", "filters"].map((name) => ({
    name,
    type: "Minecraft Filter",
    level: 5,
  }));
  const page: ModuleNode = {
    name: "Entities",
    level: 1,
    nodes: [
      {
        name: "Server Entity Documentation",
        level: 2,
        nodes: [
          {
            name: "AI Goals",
            level: 3,
            nodes: [
              {
                name: "minecraft:behavior.test",
                layout: "fields",
                level: 4,
                nodes: fields,
              },
            ],
          },
        ],
      },
    ],
  };
  const input = {
    schemas: {
      "minecraft:behavior.test": {
        properties: { entity_types: { title: "EntityTypes" } },
      },
    },
    types: {
      EntityTypes: { type: "object" },
      "Filter Group": { type: "array" },
    },
  };
  componentSections(page, { ...doc, file: "Entities" }, input);
  expect(fields.map((n) => n.typeTarget?.name)).toEqual([
    "EntityTypes",
    "Filter Group",
  ]);
});

test.each([[["a", "b", "unknown"]], [["b", "a"]], [["unknown", "b", "a"]]])(
  "nested fields match by name in the order %j, including recursive schemas",
  (names) => {
    const shape = {
      properties: {
        child: { title: "Shape" },
        a: { minimum: 1 },
        b: { maximum: 2 },
      },
    };
    const source = {
      ...data,
      schemas: { "minecraft:food": shape },
      types: { Shape: shape },
    };
    const nodes: ModuleNode[] = names.map((name) => ({
      name,
      level: 5,
      type: "Integer",
    }));
    const child: ModuleNode = {
      name: "child",
      type: "JSON Object",
      level: 4,
      layout: "fields",
      nodes,
    };
    const entry: ModuleNode = {
      name: "minecraft:food",
      level: 3,
      layout: "fields",
      nodes: [child],
    };
    const page: ModuleNode = {
      name: "Items",
      level: 1,
      nodes: [{ name: "Components", level: 2, nodes: [entry] }],
    };
    componentSections(page, doc, source);
    expect(child.typeTarget?.name).toBe("Shape");
    expect(nodes.map((n) => n.name)).toEqual(names);
    for (const n of nodes)
      expect(n.facts?.[0]?.label).toBe(
        n.name === "a" ? "Minimum" : n.name === "b" ? "Maximum" : undefined,
      );
  },
);

test("named shapes override vague scalar labels, but primitive fields stay plain", () => {
  const fields: ModuleNode[] = ["interval", "event", "name"].map((name, i) => ({
    name,
    level: 4,
    type: i ? "String" : "Decimal",
  }));
  const entry: ModuleNode = {
    name: "minecraft:food",
    level: 3,
    layout: "fields",
    nodes: fields,
  };
  const page: ModuleNode = {
    name: "Items",
    level: 1,
    nodes: [{ name: "Components", level: 2, nodes: [entry] }],
  };
  const source = {
    ...data,
    schemas: {
      "minecraft:food": {
        properties: {
          interval: { title: "FloatRange" },
          event: { title: "Trigger" },
          name: { type: "string" },
        },
      },
    },
    types: { FloatRange: { type: "object" }, Trigger: { type: "object" } },
  };
  componentSections(page, doc, source);
  expect(fields.map((n) => n.typeTarget?.name)).toEqual([
    "FloatRange",
    "Trigger",
    undefined,
  ]);
  expect(fields.map((n) => n.type)).toEqual(["Decimal", "String", "String"]);
});

test("flattened array fields only inherit unambiguous links, never the item's required flag", () => {
  for (const ambiguous of [false, true]) {
    const action: ModuleNode = {
      name: "action",
      level: 4,
      type: "JSON Object",
    };
    const entry: ModuleNode = {
      name: "minecraft:food",
      level: 3,
      layout: "fields",
      nodes: [action],
    };
    const page: ModuleNode = {
      name: "Items",
      level: 1,
      nodes: [{ name: "Components", level: 2, nodes: [entry] }],
    };
    const items = { type: "array", items: "Choice" };
    const source = {
      ...data,
      schemas: {
        "minecraft:food": {
          properties: { items, ...(ambiguous ? { more: items } : {}) },
        },
      },
      types: {
        Choice: {
          properties: { action: { title: "Action" } },
          required: ["action"],
        },
        Action: { type: "object" },
      },
    };
    componentSections(page, doc, source);
    expect(action.typeTarget?.name).toBe(ambiguous ? undefined : "Action");
    expect(action.facts).toBeUndefined();
  }
});

test("nested fields keep documented defaults, then use schema values, then show nothing", () => {
  const values = {
    zero: 0,
    disabled: false,
    empty: "",
    nullable: null,
    list: [],
    setting: 2,
  };
  const fields: ModuleNode[] = [...Object.keys(values), "unknown"].map(
    (name) => ({
      name,
      level: 5,
      type: "Value",
      ...(name === "setting" ? { default: "1" } : {}),
    }),
  );
  const group: ModuleNode = {
    name: "nested",
    level: 4,
    type: "JSON Object",
    layout: "fields",
    nodes: fields,
  };
  const entry: ModuleNode = {
    name: "minecraft:food",
    level: 3,
    layout: "fields",
    nodes: [group],
  };
  const page: ModuleNode = {
    name: "Items",
    level: 1,
    nodes: [{ name: "Components", level: 2, nodes: [entry] }],
  };
  const properties = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, { default: v }]),
  );
  const source = {
    ...data,
    schemas: {
      "minecraft:food": { properties: { nested: { title: "Nested" } } },
    },
    types: { Nested: { type: "object", properties } },
  };
  const model = render(page, componentSections(page, doc, source));
  renderBoth(model);
  expect(fields.map((n) => n.default ?? n.fieldDefault)).toEqual([
    "0",
    "false",
    '""',
    "null",
    "[]",
    "1",
    undefined,
  ]);
});

test("a badge preserves the outer array and never hides a constrained branch", () => {
  const oneOf = [{ type: "string" }, { type: "object", valueType: "string" }];
  const input = {
    ...data,
    schemas: {
      "minecraft:food": {
        properties: {
          plain: { title: "Descriptor", type: "string or object" },
          rich: { title: "Constrained", type: "string or object" },
          list: { items: "Descriptor" },
        },
      },
    },
    types: {
      Descriptor: { oneOf },
      Constrained: { oneOf: [oneOf[0], { ...oneOf[1], minLength: 1 }] },
    },
  };
  const page = { name: "Items", level: 1 };
  const model = render(page, componentSections(page, doc, input));
  const html = renderModuleHtml(model);
  checkOutput(model, html, false);
  const links = DomUtils.getElementsByTagName(
    "a",
    parseDocument(html).children,
  ).filter((link) => link.attribs.class === "module-type-link");
  expect(links.map((link) => link.attribs["data-inline-type"] ?? "")).toEqual([
    "string or object with string values",
    "",
    "array of (string or object with string values)",
  ]);
});

test("a definition stays expandable until every field and its metadata is visible", () => {
  const source = {
    ...data,
    schemas: {
      "minecraft:food": { properties: { items: { items: "Entry" } } },
    },
    types: {
      Entry: {
        type: "object",
        properties: {
          a: { type: "integer", default: 0 },
          b: { type: "string", description: "Details" },
        },
      },
    },
  };
  const a = { name: "a", level: 5, type: "Integer" };
  const b = { name: "b", level: 5, type: "String", description: ["Details"] };
  function badge(nodes: ModuleNode[]) {
    const items: ModuleNode = {
      name: "items",
      level: 4,
      type: "List",
      layout: "fields",
      nodes,
    };
    const entry: ModuleNode = {
      name: "minecraft:food",
      level: 3,
      layout: "fields",
      nodes: [items],
    };
    componentSections(
      { nodes: [{ name: "Components", nodes: [entry] }] },
      doc,
      source,
    );
    return items.inlineType;
  }
  expect(badge([b, a])).toBe("Entry[]");
  expect(badge([a])).toBeUndefined();
  expect(badge([b, { ...a, default: "1" }])).toBeUndefined();
  expect(badge([a, { ...b, description: ["Different"] }])).toBeUndefined();
});
