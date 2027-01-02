import { expect, test } from "bun:test";

import { inspect, keepsAll } from "./loss";

const keepsText = (before: string, after: string) =>
  keepsAll(inspect(before).text, inspect(after).text);

const table = "<table><tr><th>Name</th></tr><tr><td>stone</td></tr></table>";

test("added cells and facts are not a loss", () => {
  const added =
    "<table><tr><th>Name</th><th>States</th></tr><tr><td>stone</td><td><span>age <code>0</code></span></td></tr></table>";
  expect(keepsText(table, added)).toBe(true);
  expect(keepsText(added, table)).toBe(false);
});

test("a replaced, shortened or reordered value is a loss", () => {
  expect(keepsText("<p>Default 10</p>", "<p>Default 100</p>")).toBe(false);
  expect(keepsText("<p>Default -1</p>", "<p>Default 1 (int)</p>")).toBe(false);
  expect(keepsText("<p>a 1</p><p>b 2</p>", "<p>a 2</p><p>b 1</p>")).toBe(false);
});

test("markup and whitespace alone are not content", () => {
  expect(
    keepsText("<p>minecraft:stone  x</p>", "<p><span>minecraft:</span>stone x"),
  ).toBe(true);
});

test("samples keep their exact text and links their address", () => {
  const before = inspect(`<pre>{ "a": 1 }</pre><a href="#a">a</a>`);
  const after = inspect(`<pre>{"a": 1}</pre><a href="#b">a</a>`);
  expect(keepsAll(before.samples, after.samples)).toBe(false);
  expect(keepsAll(before.links, after.links)).toBe(false);
});

test("upgrading an inline list preserves adjacent facts and every value", () => {
  const before =
    "<span>From JSON schema</span><span>Allowed values <code>x</code><code>y</code></span>";
  const after =
    "<span>From JSON schema</span><module-values>Allowed values <code>x</code><code>y</code></module-values>";
  expect(keepsText(before, after)).toBe(true);
  expect(keepsText(before, after.replace("<code>y</code>", ""))).toBe(false);
});

test("a related type cannot merge into a preceding numeric constraint", () => {
  const facts = (max: string, extra = "") =>
    `<div class="module-facts"><span>Maximum <code>${max}</code></span>${extra}</div>`;
  const link = '<span><a href="#other">Other</a></span>';
  expect(keepsText(facts("1e+38"), facts("1e+38", link))).toBe(true);
  expect(keepsText(facts("1e+38"), facts("1e+39", link))).toBe(false);
});
