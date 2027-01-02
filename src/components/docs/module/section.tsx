import type { FunctionComponent } from "react";

import { clsx } from "clsx";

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
  return (
    <section
      className={clsx(node.typeLibrary ? "module-type-library" : className, {
        "module-entry": node.component,
      })}
    >
      <Heading node={node} />
      {body}
    </section>
  );
};

export default Section;
