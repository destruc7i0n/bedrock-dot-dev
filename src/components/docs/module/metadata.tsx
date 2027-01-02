import type { FunctionComponent } from "react";

import {
  columnLabel,
  columnLabels,
  type ModuleColumn,
  type ModuleNode,
} from "@lib/docs/modules/model";

interface Props {
  node: ModuleNode;
  columns?: ModuleColumn[];
  field?: boolean;
}

const Metadata: FunctionComponent<Props> = ({ node, columns = [], field }) => {
  if (!node.type && node.default === undefined) return null;
  const type = columnLabel(columns, "type");
  const hidden = field && type === columnLabels.type;
  return (
    <div className="module-meta">
      {node.type && (
        <span>
          {hidden ? <strong className="sr-only">{type} </strong> : `${type} `}
          <code>{node.type}</code>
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
