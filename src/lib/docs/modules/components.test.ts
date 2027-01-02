import { expect, test } from "bun:test";
import { DomUtils, parseDocument } from "htmlparser2";

import { componentSections } from "./components";
import { ModuleError } from "./input";
import { renderModuleMarkdown } from "./markdown";
import { createModel, type ModuleNode } from "./model";
import { checkOutput } from "./output";
import { renderModuleHtml } from "./render";
import { readSchema } from "./schema";

const doc = { major: "1.26.0.0", minor: "1.26.70.3", file: "Item" } as const;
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

const foodPage = (nodes: ModuleNode[]): ModuleNode => ({
  name: "Items",
  level: 1,
  nodes: [
    {
      name: "Components",
      level: 2,
      nodes: [{ name: "minecraft:food", level: 3, layout: "fields", nodes }],
    },
  ],
});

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
    "At least",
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
    '<span class="default">Default Value</span>',
  );
});

test("a named array item links to one definition, even when recursive", () => {
  const page = { name: "Items", level: 1 };
  const array = { type: "array", of: "Ammunition" };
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
  expect(md).toContain("- Type: `array of Ammunition`\n");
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
        properties: { ammunition: { type: "array", of: "Ammunition" } },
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
        properties: { control_flags: { type: "array", of: "Flags" } },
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
    const page = foodPage([child]);
    componentSections(page, doc, source);
    // The rest of the type follows, so it doesn't need a link.
    expect(child.typeTarget).toBeUndefined();
    expect(nodes.map((n) => n.name)).toEqual([
      ...names,
      ...["child", "a", "b"].filter((name) => !names.includes(name)),
    ]);
    expect(nodes.find((n) => n.name === "child")?.typeTarget?.name).toBe(
      "Shape",
    );
    for (const n of nodes)
      expect(n.facts?.[0]?.label).toBe(
        n.name === "a"
          ? "At least `1`"
          : n.name === "b"
            ? "At most `2`"
            : undefined,
      );
  },
);

test("named shapes override vague scalar labels, but primitive fields stay plain", () => {
  const fields: ModuleNode[] = ["interval", "event", "name"].map((name, i) => ({
    name,
    level: 4,
    type: i ? "String" : "Decimal",
  }));
  const page = foodPage(fields);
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
    const page = foodPage([action]);
    const items = { type: "array", of: "Choice" };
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
    object: { a: null, b: { c: null }, d: "" },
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
  const page = foodPage([group]);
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
    '{"b":{},"d":""}',
    "1",
    undefined,
  ]);
});

test("a type with several shapes lists each one, with its fields last", () => {
  const text = { type: "string", minLength: 1 };
  const object = { type: "object" };
  const properties = { name: { type: "string" } };
  const list = (schema: Parameters<typeof readSchema>[1]) =>
    readSchema("type", schema).choices!.map(({ name, facts = [] }) =>
      [name, ...facts.flatMap((fact) => [fact.label, ...fact.values])].join(
        " ",
      ),
    );
  expect(list({ oneOf: [object, text, object], properties })).toEqual([
    "string At least `1` character",
    "object With these fields",
  ]);
  const array = { type: "array", of: "Filter" };
  const filter = { type: "object", title: "Filter Test" };
  expect(list({ oneOf: [filter, array] })).toEqual([
    "Filter Test",
    "array of Filter Any number of items",
  ]);
  const animation = { type: "string", title: "Animation", enum: ["none"] };
  expect(list({ oneOf: [animation, object], properties })).toEqual([
    'string Allowed values "none"',
    "object With these fields",
  ]);
  const map = { type: "object", of: "string" };
  expect(list({ oneOf: [{ type: "boolean" }, map] })).toEqual([
    "boolean `true` or `false`",
    "object of string Any keys with string values",
  ]);
  const low = { type: "integer", maximum: 2 };
  const high = { type: "integer", minimum: 5 };
  expect(list({ oneOf: [low, high] })).toEqual([
    "integer At most `2`",
    "integer At least `5`",
  ]);
  expect(list({ oneOf: [text] })).toEqual([]);
  expect(list({ properties })).toEqual([]);
});

const union = (
  fields: ModuleNode[],
  schema: Parameters<typeof readSchema>[1] = {},
) => {
  const component: ModuleNode = {
    name: "minecraft:map_color",
    level: 3,
    type: "JSON Object",
    layout: "fields",
    nodes: fields,
  };
  const page: ModuleNode = {
    name: "Items",
    level: 1,
    nodes: [{ name: "Components", level: 2, nodes: [component] }],
  };
  const groups = componentSections(page, doc, {
    schemas: {
      "minecraft:map_color": {
        oneOf: [{ title: "Color", type: "string" }, { type: "object" }],
        properties: {
          color: { type: "string", maxLength: 7 },
          tint: { type: "string" },
          old: { type: "string", deprecated: true },
        },
        ...schema,
      },
    },
    types: { Color: { type: "string", pattern: "^#" } },
  });
  const model = render(page, groups);
  return { component, model, ...renderBoth(model) };
};

test("a documented component lists each shape beside its documented fields", () => {
  const color = { name: "color", level: 4, description: ["The color."] };
  const { component, html, md } = union([color]);
  expect(component.type).toBe("JSON Object");
  expect(component.nodes!.map(({ name }) => name)).toEqual(["color", "tint"]);
  expect(component.nodes![0].description).toEqual(["The color."]);
  expect(html).toContain('<span class="module-choice"><a href="#');
  expect(md).toContain("- One of:\n  - Color\n");
});

test("Markdown headings name their component without its note", () => {
  const component: ModuleNode = {
    name: "minecraft:a (See JSON Schema since 1.21.100)",
    level: 2,
    component: true,
    layout: "fields",
    nodes: [{ name: "b", level: 3, nodes: [{ name: "c", level: 4 }] }],
  };
  const { md } = renderBoth(
    render({ name: "Items", level: 1, nodes: [component] }, []),
  );
  expect(md).toContain("## minecraft:a (See JSON Schema since 1.21.100)\n");
  expect(md).toContain("### minecraft:a > b\n");
  expect(md).toContain("#### minecraft:a > b > c\n");
});

test("Markdown lists have to keep their nesting", () => {
  const { model, md } = union([{ name: "color", level: 4, type: "String" }]);
  for (const [from, to] of [
    ["  - Color\n", "- Color\n"],
    ["- At most `7` characters", "  - At most `7` characters"],
  ]) {
    const changed = md.replace(from, to);
    expect(changed).not.toBe(md);
    expect(() => checkOutput(model, changed, true)).toThrow(ModuleError);
  }
});

test("Markdown names what an array holds and lists long values once", () => {
  const values = Array.from({ length: 13 }, (_, i) => `sound_${i}`);
  const Sound = { type: "string", enum: values };
  const sections = componentSections({ name: "Items", level: 1 }, doc, {
    schemas: {
      "minecraft:noise": {
        type: "object",
        properties: {
          sound: { ...Sound, title: "Sound" },
          sounds: { type: "array", of: "Sound" },
        },
      },
    },
    types: { Sound },
  });
  const [, sounds] = sections[0].nodes![0].nodes!;
  sounds.type = "List";
  const { html, md } = renderBoth(
    render({ name: "Items", level: 1 }, sections),
  );
  expect(md).toContain("- Allowed values: see `Sound`\n");
  expect(md).toContain("- Type: `array of Sound` (`List`)\n");
  expect(md.split("sound_12")).toHaveLength(2);
  expect(html.split("sound_12")).toHaveLength(3);
});

test("fields documented in a section are merged there instead of repeated", () => {
  const color = { name: "color", level: 5, type: "String" };
  const section: ModuleNode = {
    name: "As an object",
    level: 4,
    layout: "fields",
    nodes: [color],
  };
  const { component, md } = union([section]);
  expect(component.nodes).toEqual([section]);
  expect(section.nodes!.map(({ name }) => name)).toEqual(["color", "tint"]);
  expect(component.choices).toBeUndefined();
  const other = { ...section, nodes: [color, { name: "other", level: 5 }] };
  expect(union([other]).component.nodes!.map(({ name }) => name)).toEqual([
    "As an object",
    "color",
    "tint",
  ]);
  expect(md).toContain("At most `7` characters");
});

test("a deprecated field is marked if documented, and otherwise left out", () => {
  const old = { name: "old", level: 4, description: ["Old."] };
  const names = (nodes: ModuleNode[]) =>
    union(nodes).component.nodes!.map(({ name }) => name);
  expect(names([])).toEqual(["color", "tint"]);
  expect(names([old])).toEqual(["old", "color", "tint"]);
  expect(union([{ ...old }]).md).toContain("Deprecated");
  const { md } = union([], { deprecated: true });
  expect(md).toContain("- Type: `JSON Object`\n- Deprecated");
  const page = { name: "old", deprecated: true };
  expect(renderModuleHtml({ page, notices: [] })).toContain(
    "Deprecated</span>",
  );
});

test("a deprecated component is marked even if only the schema has it", () => {
  const schemas = { "minecraft:old": { type: "string", deprecated: true } };
  const groups = componentSections({ name: "Items", level: 1 }, doc, {
    schemas,
  });
  const { html, md } = renderBoth(render({ name: "Items", level: 1 }, groups));
  expect(html).toContain("Deprecated</span>");
  expect(md).toContain("- Type: `string`\n- Deprecated");
});

test("a component only shows its type when the fields don't already", () => {
  const properties = { name: { type: "string" } };
  const schemas = {
    "minecraft:plain": { type: "object", properties },
    "minecraft:either": { type: "boolean or object", properties },
    "minecraft:empty": { type: "object" },
  };
  const page = { name: "Items", level: 1 };
  const html = renderModuleHtml(
    render(page, componentSections(page, doc, { ...data, schemas })),
  );
  const hidden = DomUtils.findAll(
    ({ attribs }) => attribs.hidden !== undefined,
    parseDocument(html).children,
  );
  expect(hidden.map((el) => DomUtils.textContent(el))).toEqual(["Type object"]);
  expect(html).toContain("<code>boolean or object</code>");
});

test("limits read as one phrase, in the singular or plural", () => {
  const limit = (schema: Parameters<typeof readSchema>[1]) =>
    readSchema("field", schema).facts?.[0]?.label;
  expect(limit({ minItems: 3, maxItems: 3 })).toBe("Exactly `3` items");
  expect(limit({ minItems: 1 })).toBe("At least `1` item");
  expect(limit({ minimum: 0, maximum: 1 })).toBe("`0` to `1`");
  expect(limit({ exclusiveMinimum: 0, maximum: 5 })).toBe(
    "At most `5`, greater than `0`",
  );
  expect(limit({ minLength: 1, maxLength: 9, pattern: "^A" })).toBe(
    "`1` to `9` characters, matches `^A`",
  );
  expect(limit({ minLength: 0 })).toBeUndefined();
  expect(limit({ maximum: Math.fround(0.9) })).toBe("At most `0.9`");
  expect(limit({ maximum: 3.4028234663852886e38 })).toBe(
    "At most `3.4028235e+38`",
  );
  expect(limit({ maxItems: 3, each: { maxLength: 9 } })).toBe(
    "At most `3` items, each at most `9` characters",
  );
  expect(limit({ maximum: 2147483648 })).toBe("At most `2147483648`");
});

test("limits follow the description, but not a list of allowed values", () => {
  const limit = { label: "At least `0`", values: [], limit: true };
  const allowed = { label: "Allowed values", values: ["1", "2"] };
  const render = (facts: ModuleNode["facts"], description = ["Speed."]) => {
    const field = { name: "speed", id: "speed", level: 2, description, facts };
    return renderModuleHtml({
      page: { name: "Fields", level: 1, layout: "fields", nodes: [field] },
      notices: [],
    });
  };
  const inline = '<p>Speed. <span class="module-limit">At least <code>0</code>';
  expect(render([limit])).toContain(inline);
  expect(render([limit, allowed])).not.toContain(inline);
  expect(render([limit], [])).toContain("module-facts");
});

test("a badge preserves the outer array and never hides a constrained branch", () => {
  const oneOf = [{ type: "string" }, { type: "object", of: "string" }];
  const input = {
    ...data,
    schemas: {
      "minecraft:food": {
        properties: {
          plain: { title: "Descriptor", type: "string or object" },
          rich: { title: "Constrained", type: "string or object" },
          list: { type: "array", of: "Descriptor" },
          map: { type: "object", of: "Descriptor" },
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
    "string or object of string",
    "",
    "array of (string or object of string)",
    "object of (string or object of string)",
  ]);
});

test("a documented field shows its whole type in place, and links to it only when a list has several shapes", () => {
  const properties = {
    a: { type: "integer", default: 0 },
    b: { type: "string" },
    old: { type: "string", deprecated: true },
  };
  const oneOf = [{ type: "string" }, { type: "object" }];
  const field = (name: string): ModuleNode => ({
    name,
    level: 4,
    type: "List",
    layout: "fields",
    nodes: [{ name: "a", level: 5, type: "Integer", description: ["Docs"] }],
  });
  const fields = ["list", "either", "eithers"].map(field);
  const page = foodPage(fields);
  const sections = componentSections(page, doc, {
    schemas: {
      "minecraft:food": {
        properties: {
          list: { type: "array", of: "Entry" },
          either: { title: "Either" },
          eithers: { type: "array", of: "Either" },
        },
      },
    },
    types: {
      Entry: { type: "object", properties },
      Either: { oneOf, properties },
    },
  });
  renderBoth(render(page, sections));
  for (const { nodes } of fields) {
    expect(nodes!.map(({ name }) => name)).toEqual(["a", "b"]);
    expect(nodes![0].description).toEqual(["Docs"]);
  }
  expect(fields.map(({ typeTarget }) => typeTarget?.name)).toEqual([
    undefined,
    undefined,
    "Either",
  ]);
  expect(fields.map(({ choices }) => !!choices?.length)).toEqual([
    false,
    true,
    false,
  ]);
});

test("entities only add undocumented components that Mojang lists", () => {
  const attribute: ModuleNode = {
    name: "minecraft:speed",
    level: 3,
    description: ["Movement speed."],
    examples: [{ text: ["authored"] }],
  };
  const page: ModuleNode = {
    name: "Entities",
    level: 1,
    nodes: [
      {
        name: "Server Entity Documentation",
        level: 2,
        nodes: [{ name: "Attributes", level: 3, nodes: [attribute] }],
      },
    ],
  };
  const input = {
    schemas: {},
    registered: ["minecraft:speed", "minecraft:seen", "minecraft:unused"],
    vanilla: {
      "minecraft:speed": {
        used_by: ["minecraft:cow", "minecraft:pig"],
        example: { identifier: "a", value: 1 },
      },
      "minecraft:seen": {
        used_by: ["b"],
        example: { identifier: "b", value: { min: 1 } },
      },
      "minecraft:replaced": {
        used_by: ["b"],
        example: { identifier: "b", value: {} },
      },
    },
    commit: "abc123",
    entities: {
      "minecraft:cow": "behavior_pack/entities/cow.json",
      "minecraft:pig": "behavior_pack/entities/pig_file.json",
    },
  };
  const entities = { ...doc, file: "Entities" } as const;
  const unlisted = { ...input, registered: [] };
  const [all] = componentSections(structuredClone(page), entities, unlisted);
  expect(all.nodes?.map(({ name }) => name)).toEqual([
    "minecraft:replaced",
    "minecraft:seen",
  ]);

  const [vanilla, ...rest] = componentSections(page, entities, input);
  expect(rest).toEqual([]);
  expect(attribute.description).toEqual(["Movement speed."]);
  expect(attribute.facts).toEqual([
    {
      label: "Used by",
      values: ["minecraft:cow", "minecraft:pig"],
      files: {
        root: "https://github.com/Mojang/bedrock-samples/blob/abc123",
        paths: [
          "behavior_pack/entities/cow.json",
          "behavior_pack/entities/pig_file.json",
        ],
      },
    },
  ]);
  expect(attribute.examples).toEqual([{ text: ["authored"] }]);
  expect(vanilla.nodes?.map(({ name }) => name)).toEqual(["minecraft:seen"]);
  expect(vanilla.nodes?.[0].facts?.map(({ label }) => label)).toEqual([
    "Used by",
  ]);
  expect(vanilla.nodes?.[0].examples?.[0].facts?.[0].values).toEqual(["b"]);
});

test("observations without a schema stay distinct in HTML and Markdown", () => {
  const page = { name: "Entities", level: 1 };
  const input = {
    schemas: {},
    vanilla: {
      "minecraft:observed": {
        example: { identifier: "minecraft:owner", value: { value: 4 } },
      },
    },
  };
  const model = render(
    page,
    componentSections(page, { ...doc, file: "Entities" }, input),
  );
  for (const output of Object.values(renderBoth(model))) {
    expect(output).toContain("minecraft:observed");
    expect(output).toContain("minecraft:owner");
    expect(output).not.toContain("Default Value");
  }
});
