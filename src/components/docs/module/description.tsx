import type { FunctionComponent } from "react";

import { descriptionParts, type ModuleNode } from "@lib/docs/modules/model";

import { Code } from "./examples";
import { Facts } from "./facts";
import { Authored, Caption } from "./text";

const Description: FunctionComponent<{ node: ModuleNode }> = ({ node }) => (
  <>
    <Caption text={node.description_title} />
    {descriptionParts(node.description ?? []).map(({ kind, text }, i) => {
      if (kind === "code") return <Code key={i} source={text} />;
      if (!text.trim()) return null;
      return (
        <p key={i}>
          <Authored text={text} />
        </p>
      );
    })}
    <Facts facts={node.facts} />
  </>
);

export default Description;
