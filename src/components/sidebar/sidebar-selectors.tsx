import { navigate } from "astro:transitions/client";

import { memo, useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FunctionComponent } from "react";

import { cn } from "@lib/cn";
import { TAG_STYLES } from "@lib/constants/tag-styles";
import { getVersionTag } from "@lib/tags/util";
import type { Tag, TagsResponse } from "@lib/types";
import { useAppTranslation } from "@lib/use-app-translation";
import { getLink, getMinorVersionTitle } from "@lib/util";
import { compareBedrockVersions, resolveFileName } from "@lib/versions/helpers";
import type { CompressedVersions } from "@lib/versions/transform";
import { decompressVersions } from "@lib/versions/transform";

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

  const versionSelectClassName = cn(
    "block w-full rounded-md leading-4 text-black focus:border-blue-300 focus:ring focus:ring-blue-200/50",
    currentTag && TAG_STYLES[currentTag]
      ? [
          TAG_STYLES[currentTag].border,
          "font-medium",
          "dark:bg-dark-gray-900",
          "dark:text-gray-200",
        ]
      : "border-gray-300 dark:border-dark-gray-800 dark:bg-dark-gray-900 dark:text-gray-200",
  );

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
    navigate(link);
  };

  const onFileChange = ({
    target: { value },
  }: ChangeEvent<HTMLSelectElement>) => {
    if (!tags) return;
    const link = getLink(major, minor, value, tags, true);
    navigate(link);
  };

  return (
    <div className="flex flex-row">
      <div className="w-1/2">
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
          className={versionSelectClassName}
        >
          {options}
        </select>
      </div>
      <div className="ml-4 w-1/2">
        <label className="sr-only mb-1 block text-sm font-bold" htmlFor="file">
          {translate("component.sidebar.file_title")}
        </label>
        {files && (
          <select
            value={file}
            disabled={!versions}
            id="file"
            onChange={onFileChange}
            className="block w-full rounded-md border-gray-300 leading-4 text-black focus:border-blue-300 focus:ring focus:ring-blue-200/50 dark:border-dark-gray-800 dark:bg-dark-gray-900 dark:text-gray-200"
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
