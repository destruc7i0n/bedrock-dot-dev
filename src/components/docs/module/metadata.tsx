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

const Type: FunctionComponent<ModuleNode> = ({
  type,
  typeTarget,
  inlineType,
}) => {
  if (!typeTarget?.id) return <code>{type}</code>;
  return (
    <code>
      <a
        className="module-type-link"
        data-inline-type={inlineType}
        href={hashOf(typeTarget.id)}
        data-astro-reload=""
      >
        {type}
      </a>
    </code>
  );
};

const Default: FunctionComponent<{ value: string }> = ({ value }) => {
  const object = value.startsWith("{") && value.endsWith("}") && value !== "{}";
  return (
    <code className={object ? "module-object-default" : undefined}>
      {value}
    </code>
  );
};

const Metadata: FunctionComponent<Props> = ({ node, columns = [], field }) => {
  const value = node.default ?? node.fieldDefault;
  if (!node.type && value === undefined) return null;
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
      {value !== undefined && (
        <span>
          {columnLabel(columns, "default")} <Default value={value} />
        </span>
      )}
    </div>
  );
};

export default Metadata;
