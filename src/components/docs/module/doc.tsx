import type { FunctionComponent } from "react";

import type { ModuleArticle } from "@lib/docs/modules/model";

import Content from "./content";
import { Heading } from "./heading";
import Metadata from "./metadata";

const ModuleDoc: FunctionComponent<ModuleArticle> = ({ page, notices }) => (
  <>
    <a id="Index" />
    <Heading node={page} />
    {notices.map((notice, i) => (
      <p key={i}>{notice}</p>
    ))}
    <div className="module-doc">
      <Metadata node={page} />
      <Content node={page} />
    </div>
  </>
);

export default ModuleDoc;
