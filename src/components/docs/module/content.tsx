import type { FunctionComponent } from "react";

import type { ModuleColumn, ModuleNode } from "@lib/docs/modules/model";

import Description from "./description";
import { Examples } from "./examples";
import Section from "./section";
import Table from "./table";
import { Caption } from "./text";

interface Props {
  node: ModuleNode;
}

const classNames = { definitions: "module-component", fields: "module-field" };

const ColumnList: FunctionComponent<{
  nodes: ModuleNode[];
  columns: ModuleColumn[];
}> = ({ nodes, columns }) => {
  const shown = columns.every(({ key, label }) =>
    key === "name" || key === "description"
      ? label.toLowerCase() === key
      : nodes.some((node) => node[key]),
  );
  if (shown) return null;
  return (
    <p className="module-columns">
      Columns: {columns.map(({ label }) => label).join(", ")}
    </p>
  );
};

const Children: FunctionComponent<Props> = ({ node }) => {
  const { nodes = [], layout, columns = [] } = node;
  if (layout === "table") return <Table nodes={nodes} columns={columns} />;
  return (
    <>
      <ColumnList nodes={nodes} columns={columns} />
      {nodes.map((child, i) => (
        <Section
          key={i}
          node={child}
          columns={columns}
          className={layout && classNames[layout]}
          field={layout === "fields"}
        />
      ))}
    </>
  );
};

const Content: FunctionComponent<Props> = ({ node }) => (
  <>
    <Description node={node} />
    <Caption text={node.nodes_title} />
    <Children node={node} />
    <Caption text={node.examples_title} />
    <Examples examples={node.examples ?? []} />
  </>
);

export default Content;
