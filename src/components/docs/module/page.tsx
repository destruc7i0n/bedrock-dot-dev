import type { FunctionComponent } from "react";

import type { ModuleDoc } from "@lib/docs/modules/model";

import Content from "./content";
import { Heading } from "./heading";
import Metadata from "./metadata";

const ModulePage: FunctionComponent<ModuleDoc> = ({ page, notices }) => (
  <>
    <a id="Index" />
    <Heading node={page} />
    {notices.map((notice, i) => (
      <p key={i}>{notice}</p>
    ))}
    <div className="module-page">
      <Metadata node={page} />
      <Content node={page} />
    </div>
  </>
);

export default ModulePage;
