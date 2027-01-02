interface Crumb {
  label: string;
  name: string;
}

export class TypeBreadcrumbs extends HTMLElement {
  private readonly crumbs = document.createElement("ol");
  private readonly overflow = document.createElement("details");
  private readonly more = document.createElement("summary");
  private readonly earlier = document.createElement("ol");
  private readonly close = document.createElement("button");
  private width = 0;
  private readonly observer = new ResizeObserver(([entry]) => {
    if (this.width === entry.contentRect.width) return;
    this.width = entry.contentRect.width;
    this.fit();
  });

  constructor() {
    super();
    this.more.textContent = "…";
    this.more.setAttribute("aria-label", "Show earlier levels");
    this.overflow.append(this.more, this.earlier);
    this.close.type = "button";
    this.close.textContent = "×";
    this.close.setAttribute("aria-label", "Close type details");
  }

  connectedCallback() {
    if (!this.childElementCount) {
      const trail = document.createElement("nav");
      trail.setAttribute("aria-label", "Type path");
      trail.append(this.overflow, this.crumbs);
      this.append(trail, this.close);
    }
    this.observer.observe(this);
    document.addEventListener("click", this.outsideClick);
  }

  disconnectedCallback() {
    this.observer.disconnect();
    document.removeEventListener("click", this.outsideClick);
  }

  private outsideClick = (event: MouseEvent) => {
    if (!this.overflow.contains(event.target as Node))
      this.overflow.open = false;
  };

  dismissOverflow() {
    if (!this.overflow.open) return false;
    this.overflow.open = false;
    this.more.focus();
    return true;
  }

  focusParent() {
    const parent = this.crumbs.querySelector<HTMLButtonElement>(
      "li:nth-last-child(2) button",
    );
    (parent ?? (this.overflow.hidden ? this.close : this.more)).focus({
      preventScroll: true,
    });
  }

  render(path: Crumb[], jumpTo: (index: number) => void, onClose: () => void) {
    this.close.onclick = onClose;
    this.earlier.replaceChildren();
    this.crumbs.replaceChildren(
      ...path.map(({ label, name }, index) => {
        const crumb = document.createElement("li");
        if (index === path.length - 1) {
          crumb.textContent = label;
          crumb.title = label;
          crumb.setAttribute("aria-current", "location");
        } else {
          const jump = document.createElement("button");
          jump.type = "button";
          jump.textContent = label;
          jump.title = name;
          jump.onclick = () => jumpTo(index);
          crumb.append(jump);
        }
        return crumb;
      }),
    );
    this.fit();
  }

  private fit() {
    if (!this.clientWidth) return;
    this.overflow.open = false;
    this.overflow.hidden = true;
    this.crumbs.prepend(...this.earlier.children);
    while (
      this.crumbs.childElementCount > 1 &&
      this.crumbs.scrollWidth > this.crumbs.clientWidth
    ) {
      this.overflow.hidden = false;
      this.earlier.append(this.crumbs.firstElementChild!);
    }
  }
}

customElements.define("type-breadcrumbs", TypeBreadcrumbs);
