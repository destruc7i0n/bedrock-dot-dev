import type { CSSProperties, FunctionComponent, ReactNode } from "react";

import { clsx } from "clsx";

import {
  fieldColumns,
  type ModuleColumn,
  type PageNode,
} from "@lib/docs/modules/model";

interface Props {
  nodes: PageNode[];
  columns: ModuleColumn[];
  children: ReactNode;
}

const Fields: FunctionComponent<Props> = ({ nodes, columns, children }) => {
  const shown = fieldColumns(nodes, columns);
  const has = (key: ModuleColumn["key"]) =>
    shown.some((column) => column.key === key);
  return (
    <div
      className={clsx("module-fields", {
        "no-type": !has("type"),
        "no-default": !has("default"),
      })}
      style={{ "--rows": nodes.length } as CSSProperties}
    >
      <div className="module-columns">
        {shown.map(({ key, label }) => (
          <span key={key} className={key}>
            {label}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
};

export default Fields;
