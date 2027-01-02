import type { FunctionComponent } from "react";

import {
  columnLabel,
  columnLabels,
  type ModuleColumn,
  type ModuleNode,
} from "@lib/docs/modules/model";

import { hashOf } from "./text";

interface Props {
  node: ModuleNode;
  columns?: ModuleColumn[];
  field?: boolean;
}

const Type: FunctionComponent<ModuleNode> = ({ type, typeTarget }) => {
  if (!typeTarget?.id) return <code>{type}</code>;
  return (
    <code>
      <a
        className="module-type-link"
        href={hashOf(typeTarget.id)}
        data-astro-reload=""
      >
        {type}
      </a>
    </code>
  );
};

const Metadata: FunctionComponent<Props> = ({ node, columns = [], field }) => {
  if (!node.type && node.default === undefined) return null;
  const type = columnLabel(columns, "type");
  const hidden = field && type === columnLabels.type;
  return (
    <div className="module-meta">
      {node.type && (
        <span>
          {hidden ? <strong className="sr-only">{type} </strong> : `${type} `}
          <Type {...node} />
        </span>
      )}
      {node.default !== undefined && (
        <span>
          {columnLabel(columns, "default")} <code>{node.default}</code>
        </span>
      )}
    </div>
  );
};

export default Metadata;
