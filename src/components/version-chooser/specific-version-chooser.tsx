import type { FunctionComponent } from "react";

import { clsx } from "clsx";

import { getSelectClassName } from "@lib/constants/tag-styles";
import { getVersionTag } from "@lib/tags/util";
import type { TagsResponse } from "@lib/types";
import { useAppTranslation } from "@lib/use-app-translation";
import { getMinorVersionTitle } from "@lib/util";

export type VersionSelectorProps = {
  majorVersions: string[];
  minorVersions: string[];

  major: string;
  minor: string;
  setMajor: (v: string) => void;
  setMinor: (v: string) => void;

  tags: TagsResponse;
};

const SpecificVersionChooser: FunctionComponent<VersionSelectorProps> = ({
  majorVersions,
  minorVersions,
  major,
  minor,
  setMinor,
  setMajor,
  tags,
}) => {
  const { t } = useAppTranslation();

  const currentTag = getVersionTag([major, minor], tags);

  const selectClassName = clsx("leading-5", getSelectClassName(currentTag));

  return (
    <>
      <div className="mb-2 w-1/2 pr-2">
        <label className="mb-2 block text-sm font-bold" htmlFor="major">
          {t("component.version_chooser.major")}
        </label>
        <select
          id="major"
          className={selectClassName}
          value={major}
          onChange={({ target: { value } }) => setMajor(value)}
        >
          {majorVersions.map((version) => (
            <option key={`major-${version}`} value={version}>
              {version}
            </option>
          ))}
        </select>
      </div>
      <div className="mb-2 w-1/2">
        <label className="mb-2 block text-sm font-bold" htmlFor="minor">
          {t("component.version_chooser.minor")}
        </label>
        <select
          id="minor"
          className={selectClassName}
          value={minor}
          onChange={({ target: { value } }) => setMinor(value)}
        >
          {minorVersions.map((version) => {
            const title = getMinorVersionTitle([major, version], tags, t);
            return (
              <option key={`minor-${version}`} value={version}>
                {title}
              </option>
            );
          })}
        </select>
      </div>
    </>
  );
};

export default SpecificVersionChooser;
