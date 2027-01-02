import { expect, test } from "bun:test";

import { enrichModule } from "./enrich";
import { ModuleError } from "./input";
import type { ModuleColumn, ModuleNode } from "./model";

const column = (key: ModuleColumn["key"], label: string) => ({ key, label });
const named = (...names: string[]): ModuleNode[] =>
  names.map((name) => ({ name }));

function enrich(page: ModuleNode, metadata: unknown) {
  const source =
    typeof metadata === "string" ? metadata : JSON.stringify(metadata);
  enrichModule(page, source);
  return page;
}

function addons(blocks: ModuleNode[], states: ModuleNode[]) {
  const registry: ModuleNode = {
    name: "Blocks",
    id: "Blocks-2",
    layout: "table",
    columns: [column("name", "Name")],
    nodes: blocks,
  };
  const table: ModuleNode = {
    name: "BlockStates",
    id: "BlockStates",
    layout: "table",
    columns: [column("name", "BlockState Name"), column("type", "Type")],
    nodes: states,
  };
  const aux: ModuleNode = {
    name: "AuxValueToBlockStatesMap",
    id: "AuxValueToBlockStatesMap",
    layout: "table",
    nodes: named("minecraft:door"),
  };
  const page: ModuleNode = {
    name: "Addons",
    nodes: [
      { name: "Blocks", id: "Blocks", nodes: [aux, table, registry] },
      { name: "Entities", id: "Entities", nodes: named("minecraft:door") },
    ],
  };
  return { page, registry, table };
}

const item = (name: string, ...properties: string[]) => ({
  name,
  properties: properties.map((name) => ({ name })),
});
const property = (name: string, type: string, ...values: unknown[]) => ({
  name,
  type,
  values: values.map((value) => ({ value })),
});

test("blocks link to documented states and show the values of others", () => {
  const open: ModuleNode = {
    name: "open_bit",
    type: "Boolean",
    default: "True, False",
    description: ["Whether it is open"],
  };
  const { page, registry, table } = addons(
    named("minecraft:door", "minecraft:log", "minecraft:air", "minecraft:old"),
    [open, { name: "unused" }, { name: "age", id: "kept" }],
  );
  const before = structuredClone(page);
  enrich(
    page,
    "\uFEFF" +
      JSON.stringify({
        data_items: [
          item("minecraft:door", "age", "open_bit"),
          item("minecraft:log", "pillar_axis", "stage", "lit", "part"),
          item("minecraft:air"),
          item("old", "age"),
        ],
        block_properties: [
          property("open_bit", "bool", false, true),
          property("age", "int", 0, 1, 2),
          property("pillar_axis", "string", "y", "x", "z"),
          property("stage", "int", 0, 1, 2, 3),
          property("lit", "bool", false, true),
          property("part", "int", 0, 2, 3),
        ],
      }),
  );
  expect(registry.columns).toEqual([
    column("name", "Name"),
    column("description", "Block states"),
  ]);
  expect(registry.nodes).toEqual([
    {
      name: "minecraft:door",
      facts: [
        { label: "age", values: [], target: "kept" },
        { label: "open_bit", values: [], target: "BlockStates.open_bit" },
      ],
    },
    {
      name: "minecraft:log",
      facts: [
        { label: "pillar_axis", values: ["y", "x", "z"] },
        { label: "stage", values: ["0 to 3"] },
        { label: "lit", values: ["false", "true"] },
        { label: "part", values: ["0", "2", "3"] },
      ],
    },
    ...named("minecraft:air", "minecraft:old"),
  ]);
  expect(table.nodes).toEqual([
    {
      name: "open_bit",
      id: "BlockStates.open_bit",
      type: "Boolean",
      default: "True, False",
      description: ["Whether it is open"],
    },
    { name: "unused" },
    { name: "age", id: "kept" },
  ]);
  registry.columns!.pop();
  for (const row of registry.nodes!) delete row.facts;
  delete open.id;
  expect(page).toEqual(before);
});

test("new state targets avoid existing ones and keep exact names", () => {
  const name = "minecraft:some_state";
  const { page, registry, table } = addons(named("minecraft:a"), named(name));
  page.nodes!.push({ name: "Other", id: `BlockStates.${name}` });
  enrich(page, {
    data_items: [item("minecraft:a", name)],
    block_properties: [property(name, "int", 0)],
  });
  const target = `BlockStates.${name}-2`;
  expect(table.nodes).toEqual([{ name, id: target }]);
  expect(registry.nodes![0].facts).toEqual([
    { label: name, values: [], target },
  ]);
});

test("listed states keep their names if their values are unclear", () => {
  const { page, registry, table } = addons(
    named("minecraft:a", "minecraft:b", "minecraft:c", "minecraft:c"),
    named("twice", "twice", "known"),
  );
  enrich(page, {
    data_items: [
      null,
      {
        name: "minecraft:a",
        properties: [
          null,
          {},
          "good",
          ...["twice", "undefined", "repeated", "repeated"].map((name) => ({
            name,
          })),
          ...["ambiguous", "empty", "mixed", "same", "object", "control"].map(
            (name) => ({ name }),
          ),
          { name: "good" },
        ],
      },
      item("minecraft:b", "good"),
      item("minecraft:b", "known"),
      item("minecraft:c", "good"),
    ],
    block_properties: [
      property("twice", "int", 0),
      property("repeated", "int", 0),
      property("ambiguous", "int", 0),
      property("ambiguous", "int", 1),
      property("empty", "int"),
      property("mixed", "int", 0, "1"),
      property("same", "string", "down", "up", "down"),
      property("object", "string", {}),
      property("control", "string", "a\nb"),
      property("good", "int", -1, 0),
    ],
  });
  expect(registry.nodes).toEqual([
    {
      name: "minecraft:a",
      facts: [
        ...["twice", "undefined"].map((label) => ({ label, values: [] })),
        { label: "repeated", values: ["0"] },
        ...["ambiguous", "empty", "mixed", "same", "object", "control"].map(
          (label) => ({ label, values: [] }),
        ),
        { label: "good", values: ["-1", "0"] },
      ],
    },
    ...named("minecraft:b", "minecraft:c", "minecraft:c"),
  ]);
  expect(table.nodes).toEqual(named("twice", "twice", "known"));
});

test("blocks without any usable match are reported", () => {
  const usable = {
    data_items: [item("minecraft:a", "age")],
    block_properties: [property("age", "int", 0)],
  };
  for (const metadata of [
    "{",
    "null",
    "[]",
    {},
    { data_items: {}, block_properties: 1 },
    { ...usable, block_properties: undefined },
    { ...usable, data_items: [item("minecraft:a")] },
    { ...usable, data_items: [item("minecraft:A", "age")] },
  ]) {
    const { page } = addons(named("minecraft:a"), named("age"));
    expect(() => enrich(page, metadata)).toThrow(ModuleError);
  }
  for (const count of [0, 2]) {
    const { page, table } = addons(named("minecraft:a"), named("age"));
    const section = page.nodes![0];
    section.nodes = section.nodes!.filter((node) => node !== table);
    for (let i = 0; i < count; i++) section.nodes.push(structuredClone(table));
    expect(() => enrich(page, usable)).toThrow(ModuleError);
  }
  const { page, registry } = addons(named("minecraft:a"), named("age"));
  registry.columns!.push(column("description", "Description"));
  expect(() => enrich(page, usable)).toThrow(ModuleError);
});
