// A lone carriage return can be part of a literal in module JSON.
export function splitLines(text: string) {
  return text.replaceAll("\r\n", "\n").split("\n");
}

export function collapse(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

const alternatives = new Intl.ListFormat("en", { type: "disjunction" });

export const orList = (names: string[]) => alternatives.format(new Set(names));
