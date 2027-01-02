import type { FunctionComponent } from "react";

import { descriptionParts, type PageNode } from "@lib/docs/modules/model";

import { Code } from "./examples";
import { Facts, Limits } from "./facts";
import { Authored, Caption } from "./text";

interface Props {
  node: PageNode;
  field?: boolean;
}

const Description: FunctionComponent<Props> = ({ node, field }) => {
  const parts = descriptionParts(node.description ?? []);
  const last = parts.at(-1);
  const inline =
    field &&
    last?.kind === "text" &&
    last.text.trim() &&
    !node.choices?.length &&
    node.facts?.every(({ limit }) => limit);
  return (
    <>
      <Caption text={node.description_title} />
      {parts.map((part, i) => {
        if (part.kind === "code") return <Code key={i} source={part.text} />;
        if (!part.text.trim()) return null;
        return (
          <p key={i}>
            <Authored text={part.text} />
            {inline && part === last && (
              <>
                {" "}
                <Limits facts={node.facts} />
              </>
            )}
          </p>
        );
      })}
      {!inline && <Facts {...node} />}
    </>
  );
};

export default Description;
