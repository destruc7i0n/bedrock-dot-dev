import { codeToHtml, type Theme } from "@pierre/highlights";

export type CodeLanguage = "json" | "javascript";

const theme: Theme = {
  name: "bedrock",
  appearance: "light",
  style: {},
  cssVariables: true,
};
const decoder = new TextDecoder();
const cache = new Map<string, string>();

export function highlightSource(source: string, lang: CodeLanguage) {
  const key = lang + "\0" + source;
  const cached = cache.get(key);
  if (cached) return cached;

  const html = decoder.decode(codeToHtml(source, { lang, theme }));
  if (html.length <= 32768) {
    if (cache.size >= 1024) cache.delete(cache.keys().next().value!);
    cache.set(key, html);
  }
  return html;
}

export function highlightCode(source: string, lang: CodeLanguage) {
  // Browsers ignore one initial newline directly after <pre>, but not inside <code>.
  return highlightSource(source, lang)
    .replace("<code>\r\n", "\r\n<code>")
    .replace("<code>\n", "\n<code>");
}
