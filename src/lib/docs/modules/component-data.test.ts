import { expect, test } from "bun:test";

import { readComponentData } from "./component-data";

const read = (schema: object, vanilla?: object) =>
  readComponentData([
    JSON.stringify(schema),
    vanilla && JSON.stringify(vanilla),
  ]);

test("follows definitions once, including recursive ones", () => {
  const { schemas, types } = read({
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
  expect(schemas).toEqual({
    "minecraft:shooter": {
      type: "object",
      description: "Shoots.",
      required: ["ammunition"],
      properties: {
        ammunition: { type: "array", items: "Ammunition" },
        mode: { type: "string or integer" },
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

test("a missing definition is an error, but either file may be absent", () => {
  const properties = { "minecraft:a": { $ref: "#/definitions/a" } };
  expect(() => read({ properties })).toThrow("missing definition");
  const vanilla = { "minecraft:a": { used_by: ["minecraft:cow"] } };
  expect(readComponentData([undefined, JSON.stringify(vanilla)])).toMatchObject(
    { schemas: {}, vanilla },
  );
  expect(read({ properties: {} }).vanilla).toEqual({});
});
