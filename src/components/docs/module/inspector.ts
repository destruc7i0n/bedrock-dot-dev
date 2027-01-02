import { choose } from "./choices";
import type { ModuleValues } from "./values";

function flattenDefinitions(library: HTMLElement) {
  const definitions = new Map<string, HTMLElement>();
  for (const section of library.querySelectorAll<HTMLElement>(
    ":scope > .module-component",
  )) {
    const details = section.querySelector("details");
    const title = details?.querySelector<HTMLElement>("summary > [id]");
    if (!details || !title) continue;
    definitions.set(title.id, section);
    details.querySelector("summary")!.remove();
    details.replaceWith(title, ...details.children);
  }

  return definitions;
}

function headingLabel(heading: Element) {
  return (heading.querySelector(".module-label") ?? heading).textContent ?? "";
}

function labelLink(link: HTMLAnchorElement, name: string) {
  const { container } = link.dataset;
  if (container && link.textContent!.startsWith(`${container} of `))
    link.textContent = container;
  link.title = name;
  link.setAttribute("aria-expanded", "false");
}

function copySection(section: HTMLElement) {
  const copy = section.cloneNode(true) as HTMLElement;
  const values = section.querySelectorAll<ModuleValues>("module-values");
  for (const [i, picker] of copy
    .querySelectorAll<ModuleValues>("module-values")
    .entries())
    picker.replaceChildren(values[i].source.cloneNode(true));
  for (const panel of copy.querySelectorAll(".module-type")) panel.remove();
  for (const link of copy.querySelectorAll("[aria-expanded]"))
    link.ariaExpanded = "false";
  for (const element of copy.querySelectorAll("[id]"))
    element.removeAttribute("id");
  return copy;
}

function createPanel(link: HTMLElement, section: HTMLElement) {
  const panel = document.createElement("div");
  panel.className = "module-type";
  panel.role = "group";
  panel.ariaLabel = link.title;
  const { container } = link.dataset;
  const {
    oneOf = "",
    each = "",
    eachOneOf = "",
  } = link.closest<HTMLElement>("module-doc")!.dataset;
  const label = section.querySelector(
    ":scope > .module-choices > .choices-title",
  );
  if (label)
    label.textContent = container
      ? eachOneOf.replace("{container}", container)
      : oneOf;
  else if (container) {
    const note = document.createElement("p");
    note.textContent = each.replace("{container}", container);
    panel.append(note);
  }
  panel.append(section);
  return panel;
}

function hideRepeated(section: HTMLElement, field: Element) {
  let row = field;
  while (row.parentElement!.closest(".module-field"))
    row = row.parentElement!.closest(".module-field")!;
  const shown = row.textContent!;
  for (const text of section.querySelectorAll<HTMLElement>(
    ":scope > p:not(:has(> strong))",
  ))
    text.hidden = shown.includes(text.textContent!);
}

export class TypeInspector {
  private readonly definitions: Map<string, HTMLElement>;
  private readonly routes = new Map<HTMLElement, HTMLElement[]>();
  private readonly panels = new Map<HTMLElement, HTMLElement>();

  constructor(
    doc: HTMLElement,
    private readonly library: HTMLElement,
  ) {
    this.definitions = flattenDefinitions(library);
    this.indexRoutes(doc);
    library.hidden = true;
  }

  handles(link: HTMLAnchorElement) {
    return link.hasAttribute("aria-expanded") && !this.library.contains(link);
  }

  connect(doc: HTMLElement, signal: AbortSignal) {
    doc.addEventListener("click", this.follow, { signal });
    doc.addEventListener("keydown", this.escape, { signal });
    signal.addEventListener("abort", () => this.closeAll(), { once: true });
  }

  reveal(target: HTMLElement) {
    if (!this.library.contains(target)) return false;
    const section = target.closest<HTMLElement>(".module-component");
    const route = section && this.routes.get(section);
    if (route) {
      this.closeAll();
      for (const link of route) this.open(link);
    } else this.library.hidden = false;
    return true;
  }

  // Routes grow breadth first, so the first path to a section is the shortest.
  private indexRoutes(doc: HTMLElement) {
    const addLink = (link: HTMLAnchorElement, parents: HTMLElement[]) => {
      const section = this.definition(link);
      if (
        !section ||
        (!parents.length && !link.closest(".module-field, .module-choice"))
      )
        return;
      labelLink(link, headingLabel(section.firstElementChild!));
      let step: HTMLElement = link;
      if (link.dataset.inlineType) {
        step = document.createElement("span");
        step.textContent = link.dataset.inlineType;
        step.title = link.title;
        step.tabIndex = -1;
        step.dataset.target = link.hash;
        link.replaceWith(step);
      }
      if (!this.routes.has(section))
        this.routes.set(section, [...parents, step]);
    };
    for (const link of doc.querySelectorAll<HTMLAnchorElement>(
      ".module-type-link, .module-choice > a",
    ))
      if (!this.library.contains(link)) addLink(link, []);
    for (const [section, route] of this.routes)
      for (const link of section.querySelectorAll<HTMLAnchorElement>(
        ".module-type-link, .module-facts a",
      ))
        addLink(link, route);
  }

  private definition(link: HTMLElement) {
    const hash =
      link instanceof HTMLAnchorElement ? link.hash : link.dataset.target!;
    return this.definitions.get(decodeURIComponent(hash.slice(1)));
  }

  private follow = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const link = (event.target as Element).closest("a");
    if (!link || !this.handles(link)) return;
    event.preventDefault();
    if (this.panels.has(link)) {
      if (!link.closest(".module-choice")) this.close(link);
      return;
    }
    this.open(link);
    const first = this.panels
      .get(link)!
      .querySelector<HTMLAnchorElement>(
        ":scope > .module-component > .module-choices > .selected > a[aria-expanded]",
      );
    if (first) this.open(first);
  };

  private escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    const target = event.target as HTMLElement;
    const panel = target.closest(".module-type");
    const link = this.panels.has(target)
      ? target
      : [...this.panels.keys()].find((key) => this.panels.get(key) === panel);
    if (!link) return;
    this.close(link);
    link.focus();
  };

  closeChoices(choice: Element) {
    for (const link of choice.parentElement!.querySelectorAll("a"))
      if (this.panels.has(link)) this.close(link);
  }

  private open(link: HTMLElement) {
    const choice = link.closest(".module-choice");
    if (choice) {
      this.closeChoices(choice);
      choose(choice);
    }
    const definition = this.definition(link)!;
    const section = this.library.contains(definition)
      ? definition
      : copySection(definition);
    const panel = createPanel(link, section);
    this.panels.set(link, panel);
    if (link instanceof HTMLAnchorElement) link.ariaExpanded = "true";
    const field = link.closest(".module-field, details, .module-component")!;
    hideRepeated(section, field);
    field.insertBefore(
      panel,
      field.querySelector(
        ":scope > :is(.module-fields, section, table, .module-example, .module-examples)",
      ),
    );
  }

  private close(link: HTMLElement) {
    const panel = this.panels.get(link)!;
    for (const inner of [...this.panels.keys()])
      if (panel.contains(inner)) this.close(inner);
    this.panels.delete(link);
    const section = panel.lastElementChild as HTMLElement;
    if ([...this.definitions.values()].includes(section))
      this.library.append(section);
    panel.remove();
    if (link instanceof HTMLAnchorElement) link.ariaExpanded = "false";
  }

  private closeAll() {
    this.library.hidden = true;
    for (const link of [...this.panels.keys()])
      if (this.panels.has(link)) this.close(link);
  }
}
