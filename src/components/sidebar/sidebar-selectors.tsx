import { memo, useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FunctionComponent } from "react";

import { clsx } from "clsx";

import { getSelectClassName } from "@lib/constants/tag-styles";
import { getVersionTag } from "@lib/tags/util";
import type { Tag, TagsResponse } from "@lib/types";
import { useAppTranslation } from "@lib/use-app-translation";
import { getLink, getMinorVersionTitle } from "@lib/util";
import { compareBedrockVersions, resolveFileName } from "@lib/versions/helpers";
import type { CompressedVersions } from "@lib/versions/transform";
import { decompressVersions } from "@lib/versions/transform";

// Loaded on demand, or the router would restore the scroll position of a long
// page before all of it has arrived.
const navigate = async (href: string) => {
  const router = await import("astro:transitions/client");
  return router.navigate(href);
};

interface Props {
  major: string;
  minor: string;
  file: string;
  tag: Tag | null;
}

type Navigation = {
  versions: ReturnType<typeof decompressVersions>;
  tags: TagsResponse;
};
// Revalidate when a persisted selector moves between releases. An open
// tab may have crossed a deployment since its last navigation.
async function loadNavigation(signal: AbortSignal): Promise<Navigation> {
  const response = await fetch("/static/versions.json", {
    signal,
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(response.statusText);
  const data: { versions: CompressedVersions; tags: TagsResponse } =
    await response.json();
  return { versions: decompressVersions(data.versions), tags: data.tags };
}

const SidebarSelectors: FunctionComponent<Props> = ({
  major,
  minor,
  file,
  tag,
}) => {
  const { t: translate } = useAppTranslation();
  const [attempt, retry] = useState(0);
  const requestKey = [major, minor, tag, attempt].join("/");
  const [result, setResult] = useState<{ key: string; data?: Navigation }>();
  useEffect(() => {
    const controller = new AbortController();
    loadNavigation(controller.signal)
      .then((data) => {
        if (!data.versions[major]?.[minor]) throw new Error("Unknown version");
        if (!controller.signal.aborted) setResult({ key: requestKey, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key: requestKey });
      });
    return () => controller.abort();
  }, [major, minor, requestKey]);

  const current = result?.key === requestKey ? result : undefined;
  const failed = current && !current.data;
  const versions = current?.data?.versions;
  const tags = current?.data?.tags;

  const translateFileName = (fileName: string) => {
    const key = fileName.toLowerCase().split(" ").join("_");
    return translate(`files.${key}`, { defaultValue: fileName });
  };

  const currentTag = tags ? getVersionTag([major, minor], tags) : tag;

  const sizeClassName = "block leading-4 lg:pr-8 lg:text-sm";

  const options = useMemo(() => {
    if (!versions || !tags)
      return <option value={`${major}/${minor}`}>{minor}</option>;

    const result = [];

    const sortedMajors = Object.keys(versions).sort(compareBedrockVersions);

    for (const majorVersion of sortedMajors) {
      const sortedMinors = Object.keys(versions[majorVersion]).sort(
        compareBedrockVersions,
      );

      const minorOptions = sortedMinors.map((minorVersion) => {
        const path = `${majorVersion}/${minorVersion}`;
        const title = getMinorVersionTitle(
          [majorVersion, minorVersion],
          tags,
          translate,
        );
        return (
          <option key={`version-${majorVersion}-${minorVersion}`} value={path}>
            {title}
          </option>
        );
      });

      result.push(
        <optgroup key={`group-${majorVersion}`} label={majorVersion}>
          {minorOptions}
        </optgroup>,
      );
    }
    return result;
  }, [major, minor, versions, tags, translate]);

  const files = versions?.[major]?.[minor] ?? [file];

  const onVersionChange = ({
    target: { value },
  }: ChangeEvent<HTMLSelectElement>) => {
    if (!versions || !tags) return;
    const parts = value.split("/");
    const [major, minor] = parts;
    const files = versions[major][minor];

    const newFile = resolveFileName(file, files);
    if (!newFile) return;
    const link = getLink(major, minor, newFile, tags, true);
    void navigate(link);
  };

  const onFileChange = ({
    target: { value },
  }: ChangeEvent<HTMLSelectElement>) => {
    if (!tags) return;
    const link = getLink(major, minor, value, tags, true);
    void navigate(link);
  };

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:gap-4">
      <div className="lg:w-1/2">
        <label
          className="sr-only mb-1 block text-sm font-bold"
          htmlFor="version"
        >
          {translate("component.sidebar.version_title")}
        </label>
        <select
          value={`${major}/${minor}`}
          disabled={!versions}
          id="version"
          onChange={onVersionChange}
          className={clsx(sizeClassName, getSelectClassName(currentTag))}
        >
          {options}
        </select>
      </div>
      <div className="lg:w-1/2">
        <label className="sr-only mb-1 block text-sm font-bold" htmlFor="file">
          {translate("component.sidebar.file_title")}
        </label>
        {files && (
          <select
            value={file}
            disabled={!versions}
            id="file"
            onChange={onFileChange}
            className={clsx(sizeClassName, getSelectClassName())}
          >
            {files.map((file) => (
              <option key={`file-${file}`} value={file}>
                {translateFileName(file)}
              </option>
            ))}
          </select>
        )}
      </div>
      {failed && (
        <button type="button" onClick={() => retry((n) => n + 1)}>
          {translate("component.sidebar.retry")}
        </button>
      )}
    </div>
  );
};

export default memo(SidebarSelectors);
