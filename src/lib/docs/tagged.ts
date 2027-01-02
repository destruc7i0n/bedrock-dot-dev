import { Tag } from "../types";
import { compareDocFiles } from "../versions/helpers";
import type { DocIdentity } from "./types";

type TaggedFiles = Record<
  Tag,
  { major: string; minor: string; files: string[] }
>;

// the stable and beta sets, which are what the sitemap and the markdown twins
// both cover
export function getTaggedFiles(
  pages: (DocIdentity & { tags: Tag[] })[],
): TaggedFiles {
  const tagged: Partial<TaggedFiles> = {};
  for (const { major, minor, file, tags } of pages) {
    for (const tag of tags) {
      const group = (tagged[tag] ??= { major, minor, files: [] });
      group.files.push(file);
    }
  }
  const { stable, beta } = tagged;
  if (!stable || !beta) throw new Error("Missing stable or beta docs");
  stable.files.sort(compareDocFiles);
  beta.files.sort(compareDocFiles);
  return { stable, beta };
}
