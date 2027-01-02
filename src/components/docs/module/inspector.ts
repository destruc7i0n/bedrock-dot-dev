import { TypeBreadcrumbs } from "./breadcrumbs";

interface Step {
  link: HTMLElement;
  section: HTMLElement;
  label: string;
  name: string;
}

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

function labelLink(
  link: HTMLAnchorElement,
  field: Element | null,
  name: string,
) {
  const heading = field?.querySelector(":scope > :is(h2,h3,h4,h5,h6)");
  const key = heading && headingLabel(heading);
  const text = link.textContent ?? "";
  if (text.toLowerCase().startsWith("array of "))
    link.textContent = name + "[]";
  else if (text.startsWith(name + " · ")) link.textContent = name;
  link.title = name;
  link.setAttribute("aria-expanded", "false");
  return key ? key + (link.textContent?.endsWith("[]") ? "[]" : "") : name;
}

// Index before any definition moves. Routes grow breadth first, so the first
// path to a section is the shortest.
function indexTypes(article: HTMLElement, library: HTMLElement) {
  const definitions = flattenDefinitions(library);
  const links = new Map<HTMLAnchorElement, Step>();
  const routes = new Map<HTMLElement, Step[]>();
  function addLink(link: HTMLAnchorElement, parents: Step[]) {
    const section = definitions.get(decodeURIComponent(link.hash.slice(1)));
    const field = link.closest(".module-field");
    if (!section || (!parents.length && !field)) return;
    const name = headingLabel(section.firstElementChild!);
    const step: Step = {
      link,
      section,
      name,
      label: labelLink(link, field, name),
    };
    if (link.dataset.inlineType) {
      const badge = document.createElement("span");
      badge.textContent = link.dataset.inlineType;
      badge.title = name;
      badge.tabIndex = -1;
      link.replaceWith(badge);
      step.link = badge;
    } else links.set(link, step);
    if (!routes.has(section)) routes.set(section, [...parents, step]);
  }
  for (const link of article.querySelectorAll<HTMLAnchorElement>(
    ".module-type-link",
  )) {
    if (!library.contains(link)) addLink(link, []);
  }
  for (const [section, path] of routes) {
    for (const link of section.querySelectorAll<HTMLAnchorElement>(
      ".module-type-link, .module-facts a",
    ))
      addLink(link, path);
  }
  return { links, routes };
}

export class TypeInspector extends HTMLElement {
  private readonly trail = new TypeBreadcrumbs();
  private stack: Step[] = [];
  private readonly types: ReturnType<typeof indexTypes>;

  constructor(
    article: HTMLElement,
    private readonly library: HTMLElement,
  ) {
    super();
    this.types = indexTypes(article, library);
    library.hidden = true;
  }

  handles(link: HTMLAnchorElement) {
    return !this.library.contains(link) && this.types.links.has(link);
  }

  connect(article: HTMLElement, signal: AbortSignal) {
    article.addEventListener("click", this.follow, { signal });
    article.addEventListener(
      "toggle",
      (event) => {
        const parent = event.target;
        if (
          parent instanceof HTMLDetailsElement &&
          !parent.open &&
          parent.contains(this)
        )
          this.hide();
      },
      { capture: true, signal },
    );
    article.addEventListener(
      "keydown",
      (event) => {
        if (
          event.key === "Escape" &&
          this.stack.length &&
          !this.trail.dismissOverflow()
        )
          this.close();
      },
      { signal },
    );
    signal.addEventListener("abort", () => this.hide(), { once: true });
  }

  reveal(target: HTMLElement) {
    if (this.contains(target)) return false;
    if (!this.library.contains(target)) {
      this.hide();
      return false;
    }
    const section = target.closest<HTMLElement>(".module-component");
    const path = section && this.types.routes.get(section);
    if (path) this.show(path);
    else {
      this.hide();
      this.library.hidden = false;
    }
    return true;
  }

  private follow = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const link = (event.target as Element).closest("a");
    if (!link || !this.handles(link)) return;
    const step = this.types.links.get(link);
    if (!step) return;
    event.preventDefault();
    if (this.stack[0]?.link === link) return this.close();
    const nested = this.contains(link);
    const previous = this.stack.findIndex((s) => s.section === step.section);
    if (!nested) this.show([step]);
    else if (previous >= 0) this.show(this.stack.slice(0, previous + 1));
    else this.show([...this.stack, step]);
    this.revealInline();
    if (nested || event.detail === 0) this.trail.focusParent();
  };

  private hide() {
    this.library.hidden = true;
    const active = this.stack.at(-1);
    if (!active) return;
    for (const picker of active.section.querySelectorAll<HTMLDetailsElement>(
      ".value-picker[open]",
    ))
      picker.open = false;
    this.library.append(active.section);
    const root = this.stack[0].link;
    if (root instanceof HTMLAnchorElement)
      root.setAttribute("aria-expanded", "false");
    this.remove();
    this.stack = [];
  }

  private close = () => {
    const root = this.stack[0];
    if (!root) return;
    this.hide();
    this.returnFocus(root.link);
  };

  private show(path: Step[]) {
    this.hide();
    const root = path[0].link;
    const field = root.closest(".module-field")!;
    this.stack = path;
    if (root instanceof HTMLAnchorElement)
      root.setAttribute("aria-expanded", "true");
    const step = path.at(-1)!;
    this.setAttribute("aria-label", step.name);
    this.setAttribute("role", "complementary");
    this.replaceChildren(this.trail, step.section);
    field.insertBefore(
      this,
      field.querySelector(
        ":scope > :is(section, table, .module-example, .module-examples)",
      ),
    );
    this.trail.render(
      path,
      (index) => {
        this.show(path.slice(0, index + 1));
        this.returnFocus(path[index + 1].link);
      },
      this.close,
    );
  }

  private returnFocus(link: HTMLElement) {
    link.focus({ preventScroll: true });
    const rect = link.getBoundingClientRect();
    if (
      rect.top < 48 + (this.contains(link) ? this.trail.offsetHeight : 0) ||
      rect.bottom > innerHeight
    )
      link.scrollIntoView({ block: "center" });
  }

  private revealInline() {
    const rect = this.getBoundingClientRect();
    const overflow = rect.top + Math.min(rect.height, 240) + 16 - innerHeight;
    const room = this.parentElement!.getBoundingClientRect().top - 56;
    if (overflow > 0 && room > 0) {
      window.scrollBy({
        top: Math.min(overflow, room),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    } else if (rect.top < 48) this.scrollIntoView({ block: "start" });
  }
}

customElements.define("type-inspector", TypeInspector);
