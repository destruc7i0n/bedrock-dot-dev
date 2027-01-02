import type { CSSProperties, FunctionComponent } from "react";

import { clsx } from "clsx";

import {
  inlineParts,
  isPicker,
  type ModuleFact,
  type PageNode,
} from "@lib/docs/modules/model";

import { Join, Link } from "./text";

const Label: FunctionComponent<ModuleFact> = ({ label, target, limit }) => {
  if (target !== undefined) return <Link id={target}>{label}</Link>;
  if (!limit) return label;
  return inlineParts(label).map(({ kind, text }, i) =>
    kind === "code" ? <code key={i}>{text}</code> : text,
  );
};

const Value: FunctionComponent<{ value: string; href?: string }> = ({
  value,
  href,
}) => {
  if (!href) return <code className="module-value">{value}</code>;
  return (
    <a href={href} target="_blank" rel="noopener">
      <code>{value}</code>
    </a>
  );
};

const ModuleValues = "module-values" as "div";

const Picker: FunctionComponent<{ fact: ModuleFact }> = ({ fact }) => {
  const { values, files } = fact;
  const separable = !values.some((value) => value.includes(", "));
  const groups = separable ? [values.join(", ")] : values;
  return (
    <ModuleValues data-root={files?.root} data-files={files?.paths.join(", ")}>
      <Label {...fact} />{" "}
      <Join
        items={groups.map((value) => (
          <Value value={value} />
        ))}
        by=", "
      />
    </ModuleValues>
  );
};

const Fact: FunctionComponent<{ fact: ModuleFact; className?: string }> = ({
  fact,
  className,
}) => {
  if (isPicker(fact)) return <Picker fact={fact} />;
  const { values, files } = fact;
  const items = values.map((value, i) => (
    <Value value={value} href={files && `${files.root}/${files.paths[i]}`} />
  ));
  return (
    <span className={className}>
      <Label {...fact} />
      {items.length > 0 && " "}
      <Join items={items} by=", " />
    </span>
  );
};

const factItems = (facts: ModuleFact[] = [], className?: string) =>
  facts.map((fact) => <Fact fact={fact} className={className} />);

export const Limits: FunctionComponent<{ facts?: ModuleFact[] }> = ({
  facts,
}) => <Join items={factItems(facts, "module-limit")} by=" " />;

const Choice: FunctionComponent<{ node: PageNode; selected: boolean }> = ({
  node,
  selected,
}) => {
  const { name = "", typeTarget, hasFields, facts } = node;
  return (
    <span
      className={clsx("module-choice", { "with-fields": hasFields, selected })}
    >
      {typeTarget?.id ? (
        <Link id={typeTarget.id}>{name}</Link>
      ) : (
        <code>{name}</code>
      )}
      {!!facts?.length && (
        <>
          {" "}
          <em>
            <Join items={factItems(facts)} by=", " />
          </em>
        </>
      )}
    </span>
  );
};

export const Facts: FunctionComponent<Pick<PageNode, "facts" | "choices">> = ({
  facts,
  choices,
}) => {
  const items = factItems(facts);
  if (!choices?.length)
    return (
      items.length > 0 && (
        <div className="module-facts">
          <Join items={items} by=" " />
        </div>
      )
    );
  const selected = choices.find(({ hasFields }) => hasFields) ?? choices[0];
  const shapes = choices.map((choice) => (
    <Choice node={choice} selected={choice === selected} />
  ));
  return (
    <div
      className="module-facts module-choices"
      style={{ "--choices": choices.length } as CSSProperties}
    >
      <span className="choices-title">One of:</span>{" "}
      <Join items={[...shapes, ...items]} by=" " />
    </div>
  );
};
