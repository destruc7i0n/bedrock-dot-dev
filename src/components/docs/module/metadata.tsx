import type { FunctionComponent } from "react";

import { clsx } from "clsx";

import {
  columnLabel,
  defaultBlock,
  type ModuleColumn,
  type PageNode,
} from "@lib/docs/modules/model";

import { Code } from "./examples";
import { Breakable, hashOf } from "./text";

interface Props {
  node: PageNode;
  columns?: ModuleColumn[];
  field?: boolean;
}

const Type: FunctionComponent<PageNode> = ({
  type,
  typeTarget,
  inlineType,
  container,
}) => {
  if (!typeTarget?.id) return <code>{type}</code>;
  return (
    <code>
      <a
        className="module-type-link"
        data-inline-type={inlineType}
        data-container={container}
        href={hashOf(typeTarget.id)}
        data-astro-reload=""
      >
        {type}
      </a>
    </code>
  );
};

const Default: FunctionComponent<{ value: string }> = ({ value }) => {
  const block = defaultBlock(value);
  if (block) return <Code source={block} />;
  if (value === "N/A") return <code>{value}</code>;
  if (!value.split(" ").some((word) => word.length > 8))
    return <code className="module-value">{value}</code>;
  return (
    <code className="module-value module-wide">
      <Breakable text={value} marks=":._" />
    </code>
  );
};

const Badge: FunctionComponent<{ children: string }> = ({ children }) => (
  <span className="ml-1 rounded-md bg-yellow-100 px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-300">
    {children}
  </span>
);

// The table of fields already shows that the component is an object.
const isObvious = ({ component, layout, nodes, type = "" }: PageNode) =>
  component &&
  layout === "fields" &&
  !!nodes?.length &&
  ["object", "json object"].includes(type.toLowerCase());

const Metadata: FunctionComponent<Props> = ({ node, columns = [], field }) => {
  const { type, deprecated } = node;
  const value = node.default ?? node.fieldDefault;
  const plain = value === undefined && !deprecated;
  if (!type && plain) return null;
  const label = (key: "type" | "default") => {
    const text = columnLabel(columns, key) + " ";
    return field ? <strong>{text}</strong> : text;
  };
  return (
    <div className="module-meta" hidden={plain && isObvious(node)}>
      {(type || deprecated) && (
        <span className={field ? "type" : undefined}>
          {type && label("type")}
          {type && <Type {...node} />}
          {deprecated && " "}
          {deprecated && <Badge>Deprecated</Badge>}
        </span>
      )}
      {value !== undefined && (
        <span
          className={
            field ? clsx("default", { empty: value === "N/A" }) : undefined
          }
        >
          {label("default")}
          <Default value={value} />
        </span>
      )}
    </div>
  );
};

export default Metadata;
