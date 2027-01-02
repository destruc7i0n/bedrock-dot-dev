import { expect, test } from "bun:test";

import { readComponentData } from "./component-data";

const read = (schema: object, vanilla?: object) =>
  readComponentData({
    schemas: JSON.stringify(schema),
    vanilla: vanilla && JSON.stringify(vanilla),
  });

test("follows definitions once, including recursive ones", () => {
  const { schemas, types, registered } = read({
    properties: {
      "minecraft:shooter": {
        $ref: "#/definitions/minecraft:shooter",
        description: "Shoots.",
      },
      "minecraft:listed": {},
    },
    definitions: {
      "minecraft:shooter": {
        type: "object",
        required: ["ammunition"],
        properties: {
          ammunition: {
            type: "array",
            items: { $ref: "#/definitions/Ammunition" },
            "x-ordinal-index": 1,
          },
          mode: {
            oneOf: [{ type: "string" }, { $ref: "#/definitions/Number" }],
          },
        },
      },
      Number: { type: "integer", minimum: 1 },
      Ammunition: {
        title: "Ammunition",
        type: "object",
        properties: {
          next: { $ref: "#/definitions/Ammunition", default: {} },
        },
      },
    },
  });
  expect(registered).toEqual(["minecraft:listed"]);
  expect(schemas).toEqual({
    "minecraft:shooter": {
      type: "object",
      description: "Shoots.",
      required: ["ammunition"],
      properties: {
        ammunition: { type: "array", of: "Ammunition" },
        mode: {
          type: "string or integer",
          oneOf: [{ type: "string" }, { type: "integer", minimum: 1 }],
        },
      },
    },
  });
  expect(types).toEqual({
    Ammunition: {
      title: "Ammunition",
      type: "object",
      properties: {
        next: { title: "Ammunition", type: "object", default: {} },
      },
    },
  });
});

test("arrays and objects name what they hold the same way", () => {
  const inner = {
    oneOf: [{ $ref: "#/definitions/Molang" }, { type: "boolean" }],
  };
  const { schemas } = read({
    properties: { "minecraft:a": { $ref: "#/definitions/a" } },
    definitions: {
      a: {
        properties: {
          list: { type: "array", items: inner },
          map: { type: "object", additionalProperties: inner },
          closed: { type: "object", additionalProperties: false },
        },
      },
      Molang: { title: "Molang", type: "string" },
    },
  });
  expect(schemas["minecraft:a"].properties).toEqual({
    list: { type: "array", of: "(Molang or boolean)" },
    map: { type: "object", of: "(Molang or boolean)" },
    closed: { type: "object" },
  });
});

test("a name with two meanings is never linked", () => {
  const list = (name: string) => ({
    type: "array",
    items: { $ref: "#/definitions/" + name },
  });
  const { types } = read({
    properties: { "minecraft:a": { $ref: "#/definitions/a" } },
    definitions: {
      a: { properties: { x: list("Box"), y: list("Box 2") } },
      Box: { title: "Box", type: "string" },
      "Box 2": { title: "Box", type: "integer" },
    },
  });
  expect(types).toEqual({});
});

test("a missing definition is an error, but any file may be absent", () => {
  const properties = { "minecraft:a": { $ref: "#/definitions/a" } };
  expect(() => read({ properties })).toThrow("missing definition");
  const vanilla = { "minecraft:a": { used_by: ["minecraft:cow"] } };
  expect(readComponentData({ vanilla: JSON.stringify(vanilla) })).toMatchObject(
    { schemas: {}, vanilla },
  );
  expect(read({ properties: {} }).vanilla).toEqual({});
  const source = {
    commit: "abc123",
    entities: { "minecraft:cod": "behavior_pack/entities/fish.json" },
  };
  expect(readComponentData({ source: JSON.stringify(source) })).toMatchObject(
    source,
  );
});
