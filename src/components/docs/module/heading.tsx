import type { FunctionComponent } from "react";

import { namespacePrefix, type PageNode } from "@lib/docs/modules/model";

import { Breakable, hashOf } from "./text";

// Pages can have thousands of rows, so only headings take a tab stop.
export const RowLink: FunctionComponent<{ id: string }> = ({ id }) => (
  <a
    href={hashOf(id)}
    className="hash-link"
    tabIndex={-1}
    aria-hidden
    data-astro-reload=""
  >
    #
  </a>
);

export const Heading: FunctionComponent<{ node: PageNode }> = ({ node }) => {
  const { level = 6, name = "", id } = node;
  const Tag = `h${level}` as "h1";
  const namespace = name.includes(" ") ? "" : namespacePrefix(name);
  const text = (
    <>
      {namespace && <span className="module-namespace">{namespace}</span>}
      <Breakable text={name.slice(namespace.length)} marks="_" />
    </>
  );
  if (id === undefined) return <Tag>{text}</Tag>;
  return (
    <Tag id={id}>
      <span className="module-label" title={name}>
        {text}
      </span>
      <a
        href={hashOf(id)}
        className="hash-link"
        aria-label={`Link to ${name}`}
        data-astro-reload=""
      >
        #
      </a>
    </Tag>
  );
};
