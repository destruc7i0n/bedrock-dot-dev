import { Fragment } from "react";
import type { FunctionComponent } from "react";

import { highlightSource } from "@lib/docs/highlight";
import type { ModuleExample } from "@lib/docs/modules/model";
import { splitLines } from "@lib/docs/text";

import { Facts } from "./facts";

const copyButton =
  '<button type="button" class="copy-snippet" title="Copy"></button>';

export const Code: FunctionComponent<{ source: string; role?: string }> = ({
  source,
  role,
}) => {
  const html = copyButton + highlightSource(source, "json");
  return (
    <div
      className="module-example"
      role={role}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

const sourceOf = ({ text }: ModuleExample) => text.join("\n");

const isShort = (example?: ModuleExample) =>
  !!example && !example.name && splitLines(sourceOf(example)).length === 1;

export const Examples: FunctionComponent<{ examples: ModuleExample[] }> = ({
  examples,
}) => {
  const groups: ModuleExample[][] = [];
  for (const example of examples) {
    const previous = groups.at(-1);
    if (isShort(example) && isShort(previous?.[0])) previous!.push(example);
    else groups.push([example]);
  }
  return groups.map((group, i) => {
    if (group.length > 1)
      return (
        <div key={i} className="module-examples" role="list">
          {group.map((example, i) => (
            <Code key={i} source={sourceOf(example)} role="listitem" />
          ))}
        </div>
      );
    const [example] = group;
    return (
      <Fragment key={i}>
        {example.name && <p>{example.name}</p>}
        <Facts facts={example.facts} />
        <Code source={sourceOf(example)} />
      </Fragment>
    );
  });
};
