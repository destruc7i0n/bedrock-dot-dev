export function unquote(text: string) {
  const inner = text.slice(1, -1);
  if (!inner || inner.includes('"') || text !== `"${inner}"`) return text;
  try {
    // Without quotes, "1" and "true" wouldn't be strings anymore.
    JSON.parse(inner);
    return text;
  } catch {
    return inner;
  }
}

export class ModuleValues extends HTMLElement {
  readonly source = document.createDocumentFragment();
  private readonly picker = document.createElement("details");
  private readonly summary = document.createElement("summary");
  private values: string[] = [];
  private links = new Map<string, string>();

  connectedCallback() {
    if (this.picker.parentNode === this) return;
    const label = this.firstChild!.textContent!.trim();
    const codes = [...this.querySelectorAll("code")].map(
      (code) => code.textContent!,
    );
    const values = (codes.length === 1 ? codes[0].split(", ") : codes).map(
      unquote,
    );
    const { root, files } = this.dataset;
    files
      ?.split(", ")
      .forEach((file, i) => this.links.set(values[i], `${root}/${file}`));
    this.values = values.sort();
    this.summary.textContent = files
      ? label
      : `${label} (${this.values.length})`;
    this.picker.className = "value-picker";
    this.picker.append(this.summary);
    this.picker.ontoggle = this.toggleList;
    this.picker.onkeydown = this.handleKey;
    this.source.append(...this.childNodes);
    this.append(this.picker);
  }

  private toggleList = () => {
    if (!this.picker.open) {
      while (this.summary.nextElementSibling)
        this.summary.nextElementSibling.remove();
      return;
    }
    if (this.picker.childElementCount > 1) return;
    const {
      copy = "",
      filter = "",
      noMatches = "",
    } = this.closest<HTMLElement>("module-doc")?.dataset ?? {};
    const tools = document.createElement("div");
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = filter;
    search.setAttribute("aria-label", search.placeholder);
    const count = document.createElement("span");
    count.setAttribute("role", "status");
    tools.append(search, count);
    const list = document.createElement("div");
    list.className = "value-list";
    this.picker.append(tools, list);
    const render = () => {
      const q = search.value.trim().toLowerCase();
      const matches = this.values.filter((value) =>
        value.toLowerCase().includes(q),
      );
      count.textContent = matches.length
        ? `${matches.length} / ${this.values.length}`
        : noMatches;
      list.replaceChildren(
        ...matches.map((value, index) => {
          const href = this.links.get(value);
          const item = document.createElement(href ? "a" : "button");
          if (item instanceof HTMLAnchorElement) {
            item.href = href!;
            item.target = "_blank";
            item.rel = "noopener";
          } else {
            item.type = "button";
            item.title = copy;
          }
          item.tabIndex = index ? -1 : 0;
          item.textContent = value;
          return item;
        }),
      );
      list.scrollTop = 0;
    };
    search.oninput = render;
    render();
  };

  private handleKey = (event: KeyboardEvent) => {
    if (!this.picker.open) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      const input = this.querySelector("input");
      if (input?.value) {
        input.value = "";
        input.dispatchEvent(new Event("input"));
        input.focus();
      } else {
        this.picker.open = false;
        this.summary.focus();
      }
      return;
    }
    const item = event.target as HTMLElement;
    if (!item.matches(".value-list > *")) return;
    const next =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? item.nextElementSibling
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? item.previousElementSibling
          : null;
    if (!(next instanceof HTMLElement)) return;
    event.preventDefault();
    item.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  };
}

customElements.define("module-values", ModuleValues);
