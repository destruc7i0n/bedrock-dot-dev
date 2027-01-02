import type { ParseKeys } from "i18next";

import type { BedrockVersions } from "@lib/versions/types";

import { docPath } from "./docs/urls";
import { getVersionTag } from "./tags/util";
import type { TagsResponse } from "./types";
import { Tag } from "./types";
import { compareBedrockVersions } from "./versions/helpers";

export const getLink = (
  major: string,
  minor: string,
  file: string,
  tags: TagsResponse,
  replaceWithTagged: boolean = true,
) => {
  if (replaceWithTagged) {
    const version = [major, minor];
    const tag = getVersionTag(version, tags);
    if (tag === Tag.Stable) return docPath(Tag.Stable, file);
    if (tag === Tag.Beta) return docPath(Tag.Beta, file);
  }
  // docPath encodes the file the same way, so both spellings match
  return `/docs/${major}/${minor}/${encodeURIComponent(file)}`;
};

export const getMinorVersionTitle = (
  version: string[],
  tags: TagsResponse,
  t: (key: ParseKeys) => string,
) => {
  let title = version[1];
  const tag = getVersionTag(version, tags);
  if (tag === Tag.Beta)
    title += ` (${t("component.version_chooser.beta_string")})`;
  if (tag === Tag.Stable)
    title += ` (${t("component.version_chooser.stable_string")})`;
  return title;
};

export type ParsedUrlResponse = {
  major: string;
  minor: string;
};

export const parseUrlQuery = (
  query: string,
  versions: BedrockVersions,
): ParsedUrlResponse => {
  const parts = query.split("/");

  const parsed: ParsedUrlResponse = { major: "", minor: "" };
  const [major, minor] = parts;

  if (major && versions[major]) {
    parsed["major"] = parts[0];
    if (minor && versions[major][minor]) {
      parsed["minor"] = parts[1];
    }
  }

  return parsed;
};

export const isVersionSince = (version: string, since: string) => {
  return compareBedrockVersions(since, version) >= 0;
};

export const isVersionBefore = (version: string, before: string) => {
  return compareBedrockVersions(before, version) < 0;
};
