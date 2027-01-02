class ModuleValues extends HTMLElement {
  private readonly picker = document.createElement("details");
  private readonly summary = document.createElement("summary");
  private values: string[] = [];

  connectedCallback() {
    if (this.picker.parentNode === this) return;
    const codes = [...this.querySelectorAll("code")].map(
      (code) => code.textContent!,
    );
    this.values = (codes.length === 1 ? codes[0].split(", ") : codes)
      .map((text) => (text.startsWith('"') ? String(JSON.parse(text)) : text))
      .sort();
    this.summary.textContent = this.values.length + " allowed values";
    this.picker.className = "value-picker";
    this.picker.append(this.summary);
    this.picker.ontoggle = this.toggleList;
    this.picker.onkeydown = this.handleKey;
    this.replaceChildren(this.picker);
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
    } = this.closest<HTMLElement>("module-article")?.dataset ?? {};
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
          const button = document.createElement("button");
          button.type = "button";
          button.tabIndex = index ? -1 : 0;
          button.title = copy;
          button.textContent = value;
          return button;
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
    const button = event.target;
    if (!(button instanceof HTMLButtonElement)) return;
    const next =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? button.nextElementSibling
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? button.previousElementSibling
          : null;
    if (!(next instanceof HTMLButtonElement)) return;
    event.preventDefault();
    button.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  };
}

customElements.define("module-values", ModuleValues);
