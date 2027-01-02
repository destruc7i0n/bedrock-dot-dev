import type { FunctionComponent } from "react";

import type { ModuleFact } from "@lib/docs/modules/model";

import { Join, Link } from "./text";

// A custom element that turns its values into a searchable list.
const ModuleValues = "module-values" as "div";

const Fact: FunctionComponent<ModuleFact> = ({ label, values, target }) => {
  const picker = label === "Allowed values" && values.length > 12;
  const Tag = picker ? ModuleValues : "span";
  const separable = !values.some((value) => value.includes(", "));
  const groups = picker && separable ? [values.join(", ")] : values;
  return (
    <Tag>
      {target === undefined ? label : <Link id={target}>{label}</Link>}
      {groups.length > 0 && " "}
      <Join
        items={groups.map((value) => (
          <code>{value}</code>
        ))}
        by=", "
      />
    </Tag>
  );
};

export const Facts: FunctionComponent<{ facts?: ModuleFact[] }> = ({
  facts = [],
}) =>
  facts.length > 0 && (
    <div className="module-facts">
      <Join
        items={facts.map((fact) => (
          <Fact {...fact} />
        ))}
        by=" "
      />
    </div>
  );
