import { useEffect, useState } from "react";
import type { FunctionComponent } from "react";

import { clsx } from "clsx";

import { getSelectClassName } from "@lib/constants/tag-styles";
import { Tag } from "@lib/types";
import { useAppTranslation } from "@lib/use-app-translation";

import type { VersionSelectorProps } from "./specific-version-chooser";

const TagVersionChooser: FunctionComponent<VersionSelectorProps> = ({
  tags,
  setMajor,
  setMinor,
}) => {
  const { t } = useAppTranslation();
  const [version, setVersion] = useState(Tag.Stable);

  const updateVersion = () => {
    const [major, minor] = tags[version];
    setMajor(major);
    setMinor(minor);
  };

  useEffect(updateVersion, [version, tags, setMajor, setMinor]);

  const selectClassName = clsx("leading-5", getSelectClassName(version));

  return (
    <div className="mb-2 w-full">
      <label className="mb-2 block text-sm font-bold" htmlFor="tag">
        {t("component.version_chooser.tagged_version_title")}
      </label>
      <select
        id="tag"
        className={selectClassName}
        value={version}
        onChange={({ target: { value } }) => setVersion(value as Tag)}
      >
        <option value={Tag.Stable}>
          {tags.stable[1]} ({t("component.version_chooser.stable_string")})
        </option>
        <option value={Tag.Beta}>
          {tags.beta[1]} ({t("component.version_chooser.beta_string")})
        </option>
      </select>
    </div>
  );
};

export default TagVersionChooser;
