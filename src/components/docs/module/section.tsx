import type { FunctionComponent } from "react";

import type { ModuleColumn, PageNode } from "@lib/docs/modules/model";

import Content from "./content";
import { Heading } from "./heading";
import Metadata from "./metadata";

interface Props {
  node: PageNode;
  columns: ModuleColumn[];
  className?: string;
  field?: boolean;
}

const Section: FunctionComponent<Props> = ({
  node,
  columns,
  className,
  field = false,
}) => {
  const body = (
    <>
      <Metadata node={node} columns={columns} field={field} />
      <Content node={node} field={field} />
    </>
  );
  if (!node.name || node.id === undefined) return body;
  const heading = <Heading node={node} />;
  return (
    <section className={node.typeLibrary ? "module-type-library" : className}>
      {node.component ? (
        <details open className="module-disclosure">
          <summary>{heading}</summary>
          {body}
        </details>
      ) : (
        <>
          {heading}
          {body}
        </>
      )}
    </section>
  );
};

export default Section;
