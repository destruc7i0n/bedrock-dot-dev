import type { FunctionComponent } from "react";

import {
  showsColumns,
  type ModuleColumn,
  type PageNode,
} from "@lib/docs/modules/model";

import Description from "./description";
import { Examples } from "./examples";
import Fields from "./fields";
import Section from "./section";
import Table from "./table";
import { Caption } from "./text";

interface Props {
  node: PageNode;
  field?: boolean;
}

const classNames = { definitions: "module-component", fields: "module-field" };

const ColumnList: FunctionComponent<{
  nodes: PageNode[];
  columns: ModuleColumn[];
}> = ({ nodes, columns }) => {
  if (showsColumns(nodes, columns)) return null;
  return <p>Columns: {columns.map(({ label }) => label).join(", ")}</p>;
};

const Children: FunctionComponent<Props> = ({ node }) => {
  const { nodes = [], layout, columns = [] } = node;
  if (layout === "table") return <Table nodes={nodes} columns={columns} />;
  const sections = nodes.map((child, i) => (
    <Section
      key={i}
      node={child}
      columns={columns}
      className={layout && classNames[layout]}
      field={layout === "fields"}
    />
  ));
  if (layout === "fields" && nodes.length)
    return (
      <Fields nodes={nodes} columns={columns}>
        {sections}
      </Fields>
    );
  return (
    <>
      <ColumnList nodes={nodes} columns={columns} />
      {sections}
    </>
  );
};

const Content: FunctionComponent<Props> = ({ node, field = false }) => {
  const { component, examples = [] } = node;
  const samples = (
    <>
      <Caption text={node.examples_title} />
      <Examples examples={examples} />
    </>
  );
  return (
    <>
      <Description node={node} field={field} />
      <Caption text={node.nodes_title} />
      <Children node={node} />
      {component && examples.some((e) => e.name || e.text.length > 1) ? (
        <div className="module-samples">{samples}</div>
      ) : (
        samples
      )}
    </>
  );
};

export default Content;
