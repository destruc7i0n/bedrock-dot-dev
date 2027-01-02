import { Parser } from "htmlparser2";

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const INLINE = new Set([
  "a",
  "b",
  "code",
  "em",
  "i",
  "module-values",
  "span",
  "strong",
]);

// Whitespace can change without losing anything. A name like minecraft:stone or
// a number like -1.5 is one word, so that a part of another cannot replace it.
export const words = (text: string) =>
  text.match(/[\p{L}\p{N}_:.-]*[\p{L}\p{N}_]|\S/gu) ?? [];

export function inspect(html: string) {
  const anchors: string[] = [];
  const links: string[] = [];
  const targets = new Set<string>();
  const samples: string[] = [];
  let code: string | undefined;
  let text = "";
  let textareas = 0;
  let factDepth = 0;
  new Parser({
    onopentag(name, attrs) {
      if (factDepth === 1 || !INLINE.has(name)) text += " ";
      if (factDepth || attrs.class === "module-facts") factDepth++;
      if (attrs.id) targets.add(attrs.id);
      if (
        attrs.id &&
        ((name === "a" && attrs.class === "anchor") || HEADINGS.has(name))
      )
        anchors.push(attrs.id);
      if (attrs.href) links.push(attrs.href);
      if (name === "pre") code = "";
      if (name === "textarea") textareas++;
    },
    ontext(value) {
      if (code !== undefined) code += value;
      else text += value;
    },
    onclosetag(name) {
      if (factDepth) factDepth--;
      if (!INLINE.has(name)) text += " ";
      if (name === "pre" && code !== undefined) {
        samples.push(code);
        code = undefined;
      }
    },
  }).end(html);
  return { text: words(text), anchors, links, samples, textareas, targets };
}

export function keepsAll(before: string[], after: string[]) {
  let kept = 0;
  for (const item of after) if (item === before[kept]) kept++;
  return kept === before.length;
}
