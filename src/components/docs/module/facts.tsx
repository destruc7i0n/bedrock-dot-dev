import type { FunctionComponent } from "react";

import type { ModuleFact } from "@lib/docs/modules/model";

import { Join, Link } from "./text";

const Fact: FunctionComponent<ModuleFact> = ({ label, values, target }) => (
  <span
    className={
      label === "Allowed values" && values.length > 12
        ? "module-choices"
        : undefined
    }
  >
    {target === undefined ? label : <Link id={target}>{label}</Link>}
    {values.length > 0 && " "}
    <Join
      items={values.map((value) => (
        <code>{value}</code>
      ))}
      by=", "
    />
  </span>
);

export const Facts: FunctionComponent<{ facts?: ModuleFact[] }> = ({
  facts = [],
}) =>
  facts.length > 0 && (
    <div className="module-facts">
      {facts.map((fact, i) => (
        <Fact key={i} {...fact} />
      ))}
    </div>
  );
