import type { Tag } from "../types";

export const docPath = (tag: Tag | string, file: string) =>
  `/docs/${tag}/${encodeURIComponent(file)}`;

export const docMarkdownPath = (tag: Tag | string, file: string) =>
  `${docPath(tag, file)}.md`;
