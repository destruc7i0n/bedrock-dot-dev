import { isObject, ModuleError } from "./input";
import { allocateId, visit, type ModuleFact, type ModuleNode } from "./model";

type Entry = Record<string, unknown>;

export function enrichModule(page: ModuleNode, source: string): void {
  let metadata: unknown;
  try {
    metadata = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    throw new ModuleError("invalid JSON in the vanilla blocks");
  }
  if (!isObject(metadata) || !enrichBlocks(page, metadata))
    throw new ModuleError("no blocks to add states to");
}

const isText = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.isWellFormed() &&
  !/\p{Cc}/u.test(value);

const toList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

function byName<T extends { name?: unknown }>(entries: T[]) {
  const result = new Map<string, T | undefined>();
  for (const entry of entries)
    if (isText(entry.name))
      result.set(entry.name, result.has(entry.name) ? undefined : entry);
  return result;
}

const readEntries = (value: unknown) => byName(toList(value).filter(isObject));

function find(node: ModuleNode, ...path: string[]): ModuleNode | undefined {
  let found: ModuleNode | undefined = node;
  for (const name of path) found = found && byName(found.nodes ?? []).get(name);
  return found;
}

const valueTypes: Record<string, (value: unknown) => boolean> = {
  bool: (value) => typeof value === "boolean",
  int: Number.isSafeInteger,
  string: isText,
};

function readValues({ type, values }: Entry): string[] {
  const isValid =
    typeof type === "string" && Object.hasOwn(valueTypes, type)
      ? valueTypes[type]
      : undefined;
  const list = toList(values).map((v) => (isObject(v) ? v.value : undefined));
  if (!isValid || !list.every(isValid) || new Set(list).size < list.length)
    return [];
  const [first] = list;
  if (
    typeof first === "number" &&
    list.length > 2 &&
    list.every((value, i) => value === first + i)
  )
    return [`${first} to ${list.at(-1)}`];
  return list.map(String);
}

function enrichBlocks(page: ModuleNode, metadata: Entry) {
  const registry = find(page, "Blocks", "Blocks");
  const table = find(page, "Blocks", "BlockStates");
  if (
    !table ||
    !Array.isArray(metadata.data_items) ||
    !Array.isArray(metadata.block_properties) ||
    registry?.layout !== "table" ||
    registry.columns?.map(({ key }) => key).join() !== "name"
  )
    return false;
  const items = readEntries(metadata.data_items);
  const properties = readEntries(metadata.block_properties);
  const states = byName(table.nodes ?? []);
  const scope = table.id ?? "module.BlockStates";
  const used = getIds(page);

  function getFact(name: string): ModuleFact {
    const property = properties.get(name);
    if (!property) return { label: name, values: [] };
    if (!states.has(name)) return { label: name, values: readValues(property) };
    const state = states.get(name);
    if (!state) return { label: name, values: [] };
    state.id ??= allocateId(used, `${scope}.${name}`);
    return { label: name, values: [], target: state.id };
  }

  let found = false;
  for (const [name, row] of byName(registry.nodes ?? [])) {
    if (!row || !name.includes(":")) continue;
    const facts = [...readEntries(items.get(name)?.properties).keys()].map(
      getFact,
    );
    if (!facts.length) continue;
    row.facts = facts;
    found = true;
  }
  if (found)
    registry.columns.push({ key: "description", label: "Block states" });
  return found;
}

function getIds(page: ModuleNode) {
  const ids = new Set(["Index"]);
  visit(page, ({ id }) => {
    if (id !== undefined) ids.add(id);
  });
  return ids;
}
