import { Fragment } from "react";
import type { FunctionComponent, ReactNode } from "react";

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

export const Breakable: FunctionComponent<{ text: string; marks: string }> = ({
  text,
  marks,
}) => {
  const parts = [""];
  for (const character of text) {
    parts[parts.length - 1] += character;
    if (marks.includes(character)) parts.push("");
  }
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
};

export const Authored: FunctionComponent<{ text: string }> = ({ text }) =>
  inlineParts(text).map((part, i) =>
    part.kind === "code" ? (
      <code key={i} className="module-value text-[0.9em]">
        {part.text}
      </code>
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
