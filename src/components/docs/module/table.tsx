import type { FunctionComponent } from "react";

import {
  inlineParts,
  type ModuleColumn,
  type PageNode,
} from "@lib/docs/modules/model";

import Content from "./content";
import { Heading, RowLink } from "./heading";
import { Authored } from "./text";

interface Props {
  nodes: PageNode[];
  columns: ModuleColumn[];
}

const NameCell: FunctionComponent<{ node: PageNode }> = ({ node }) => {
  const { id, level, name = "" } = node;
  if (level) return <Heading node={node} />;
  const text = <Authored text={name} />;
  if (id === undefined) return text;
  const marked = inlineParts(name).some(({ kind }) => kind === "code");
  return (
    <>
      {marked ? text : <code>{name}</code>}
      <RowLink id={id} />
    </>
  );
};

const Cell: FunctionComponent<{
  node: PageNode;
  column: ModuleColumn["key"];
}> = ({ node, column }) => {
  switch (column) {
    case "name":
      return <NameCell node={node} />;
    case "description":
      return <Content node={node} />;
    case "type":
      return node.type;
    case "default":
      return node.default;
  }
};

const Table: FunctionComponent<Props> = ({ nodes, columns }) => {
  // Avoid :has() on tables that can have thousands of rows.
  const stacked =
    columns.length === 2 && nodes.some(({ facts }) => facts?.length);
  return (
    <table className={stacked ? "module-facts-table" : undefined}>
      <thead>
        <tr>
          {columns.map(({ key, label }) => (
            <th key={key} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {nodes.map((node, i) => (
          <tr key={i} id={node.level ? undefined : node.id}>
            {columns.map(({ key }) => (
              <td key={key}>
                <Cell node={node} column={key} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export default Table;
