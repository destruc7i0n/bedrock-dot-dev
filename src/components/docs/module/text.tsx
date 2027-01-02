import { Fragment } from "react";
import type { FunctionComponent, ReactNode } from "react";

import { highlightTokens } from "@lib/docs/highlight";
import { inlineParts } from "@lib/docs/modules/model";

export const Join: FunctionComponent<{ items: ReactNode[]; by: string }> = ({
  items,
  by,
}) =>
  items.map((item, i) => (
    <Fragment key={i}>
      {i > 0 && by}
      {item}
    </Fragment>
  ));

const InlineCode: FunctionComponent<{ source: string }> = ({ source }) => (
  <code className="module-inline">
    {highlightTokens(source, "javascript").map(({ text, color }, i) =>
      color ? (
        <span key={i} style={{ color }}>
          {text}
        </span>
      ) : (
        text
      ),
    )}
  </code>
);

// Text from the docs, which may have code between backticks.
export const Authored: FunctionComponent<{ text: string }> = ({ text }) =>
  inlineParts(text).map((part, i) =>
    part.kind === "code" ? (
      <InlineCode key={i} source={part.text} />
    ) : (
      part.text
    ),
  );

export const Caption: FunctionComponent<{ text?: string }> = ({ text }) =>
  text && (
    <p>
      <strong>{text}</strong>
    </p>
  );

export const hashOf = (id: string) => "#" + encodeURIComponent(id);

export const Link: FunctionComponent<{ id: string; children: ReactNode }> = ({
  id,
  children,
}) => (
  <a href={hashOf(id)} data-astro-reload="">
    {children}
  </a>
);
