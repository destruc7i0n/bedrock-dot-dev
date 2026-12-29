import type { Edit, ParsedDoc } from "./parse";

type Anchor = Extract<Edit, { id: string }>;

function depth(anchor: Anchor) {
  return anchor.kind === "heading" ? anchor.level : Infinity;
}

function uniqueId(
  id: string,
  parent: string | undefined,
  reserved: Set<string>,
) {
  const name = parent ? `${parent}-${id}` : id;
  const base = Array.from(name, (c) =>
    " \t\n\f\r".includes(c) ? "-" : c,
  ).join("");
  let candidate = parent ? base : `${base}-2`;
  let suffix = parent ? 2 : 3;
  while (reserved.has(candidate)) candidate = `${base}-${suffix++}`;
  reserved.add(candidate);
  return candidate;
}

export function assignAnchors({ edits, index }: ParsedDoc, file: string) {
  const anchors = edits.filter((edit): edit is Anchor => "id" in edit);
  const groups = Map.groupBy(anchors, (anchor) => anchor.id);
  const reserved = new Set(groups.keys());
  for (const matches of groups.values()) {
    // A changes table can mention a query before its definition.
    if (matches.length > 1 && matches[0].kind === "query") {
      const definition = matches.findIndex(
        (a) => a.kind === "query" && a.section.startsWith("List"),
      );
      if (definition > 0) matches.unshift(...matches.splice(definition, 1));
    }
  }

  const owners = new Map<Anchor, string>();

  const indexedParents = new Map<string, string>();
  for (const anchor of anchors) {
    const { id } = anchor;
    const level = depth(anchor);
    const container = anchor.kind === "heading" ? anchor.parent : undefined;
    const parent = container ?? indexedParents.get(id);
    if (parent && index.get(parent)?.entries.has(id))
      owners.set(anchor, parent);
    if (groups.get(id)?.[0] !== anchor)
      anchor.id = uniqueId(id, parent, reserved);

    if (anchor.kind !== "heading") continue;

    // Flat documents can list the same name as a child and later as
    // a top-level section. The document itself owns the latter.
    const group = (level === 1 || owners.has(anchor)) && index.get(id);
    if (!group) continue;
    if (parent && parent !== file) indexedParents.set(id, file);
    else indexedParents.delete(id);
    for (const child of group.entries.keys()) indexedParents.set(child, id);
  }

  // The index refers to actual sections, even when ID Lists repeats their names.
  for (const [id, matches] of groups) {
    if (matches.length === 1) continue;
    const level = Math.min(...matches.map(depth));
    groups.set(
      id,
      matches.filter((anchor) => depth(anchor) === level || owners.has(anchor)),
    );
  }
  return { groups, owners };
}
