import "./values";

import { TypeInspector } from "./inspector";

// Repeated clicks on a disclosure would select the content that moves under the
// mouse.
function preventToggleSelection(event: MouseEvent) {
  if (event.detail > 1 && (event.target as Element).closest("summary"))
    event.preventDefault();
}

function enableDefaults(article: HTMLElement) {
  for (const code of article.querySelectorAll<HTMLElement>(
    ".module-object-default",
  )) {
    const label = code.parentElement!;
    if (label instanceof HTMLDetailsElement) continue;
    let value;
    try {
      value = JSON.parse(code.textContent!);
    } catch {
      continue;
    }
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = label.firstChild!.textContent!.trim() + " {…}";
    // Avoid changing numeric literals outside JavaScript's precision.
    if (JSON.stringify(value) === code.textContent)
      code.textContent = JSON.stringify(value, null, 2);
    details.append(summary, code);
    label.replaceWith(details);
  }
}

function openAround(element: Element | null) {
  let opened = false;
  let details = element?.closest("details");
  while (details) {
    opened ||= !details.open;
    details.open = true;
    details = details.parentElement?.closest("details");
  }
  return opened;
}

class ModuleArticle extends HTMLElement {
  private listeners?: AbortController;
  private inspector?: TypeInspector;
  private closedForPrint: HTMLDetailsElement[] = [];
  private statusTimer?: ReturnType<typeof setTimeout>;

  connectedCallback() {
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    this.addEventListener("mousedown", preventToggleSelection, { signal });
    const library = this.querySelector<HTMLElement>(".module-type-library");
    if (library) this.inspector ??= new TypeInspector(this, library);
    this.inspector?.connect(this, signal);
    enableDefaults(this);
    // Capture, so both sides are open before <sidebar-content> scrolls.
    const early = { signal, capture: true };
    document.addEventListener("astro:page-load", this.reveal, early);
    window.addEventListener("hashchange", this.reveal, early);
    document.addEventListener("click", this.followLink, early);
    window.addEventListener("beforeprint", this.expandForPrint, { signal });
    window.addEventListener("afterprint", this.restoreAfterPrint, { signal });
    for (const code of this.querySelectorAll<HTMLElement>(".module-inline")) {
      code.tabIndex = 0;
      code.setAttribute("role", "button");
      code.title = this.dataset.copy!;
    }
    this.addEventListener("click", this.copyValue, { signal });
    this.addEventListener("click", this.copySnippet, { signal });
    this.addEventListener("click", this.copyInline, { signal });
    this.addEventListener("keydown", this.copyInline, { signal });
  }

  disconnectedCallback() {
    this.listeners?.abort();
    clearTimeout(this.statusTimer);
  }

  private reveal = () => {
    let id: string;
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return false;
    }
    if (!id) return false;
    const target = document.getElementById(id);
    const inspected =
      target && this.contains(target) && this.inspector?.reveal(target);
    const opened = this.contains(target) && (openAround(target) || !!inspected);
    if (opened) target?.scrollIntoView();
    const link = document.querySelector(
      `sidebar-content .sidebar-id[href="#${encodeURIComponent(id)}"]`,
    );
    return openAround(link) || opened;
  };

  // Following a link to the current fragment again fires no hashchange, so
  // send one if anything was closed. <sidebar-content> then scrolls as usual.
  private followLink = ({ target }: MouseEvent) => {
    const link = (target as Element).closest("a");
    // Revealing these here would move the clicked link before the inspector
    // gets the event.
    if (link && this.inspector?.handles(link)) return;
    if (link?.hash && link.href === location.href && this.reveal())
      window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  private expandForPrint = () => {
    const closed = this.querySelectorAll<HTMLDetailsElement>(
      ".module-disclosure:not([open])",
    );
    for (const section of closed) section.open = true;
    this.closedForPrint.push(...closed);
  };

  private restoreAfterPrint = () => {
    for (const section of this.closedForPrint) section.open = false;
    this.closedForPrint = [];
  };

  private async copyText(text: string, code: Element, button?: Element) {
    let copied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      getSelection()?.selectAllChildren(code);
      copied = false;
    }
    const status = this.querySelector(":scope > [role=status]")!;
    status.classList.toggle("sr-only", copied && !!button);
    status.textContent = copied ? this.dataset.copied! : this.dataset.selected!;
    clearTimeout(this.statusTimer);
    this.querySelector(".copied")?.classList.remove("copied");
    if (copied) button?.classList.add("copied");
    this.statusTimer = setTimeout(() => {
      status.textContent = "";
      button?.classList.remove("copied");
    }, 2000);
  }

  private copyValue = ({ target }: MouseEvent) => {
    const value = (target as Element).closest<HTMLButtonElement>(
      "module-values button",
    );
    if (value) void this.copyText(value.textContent!, value);
  };

  private copySnippet = ({ target }: MouseEvent) => {
    const button = (target as Element).closest<HTMLElement>(".copy-snippet");
    const code = button?.closest(".module-example")?.querySelector("code");
    if (button && code) void this.copyText(code.textContent!, code, button);
  };

  private copyInline = (event: MouseEvent | KeyboardEvent) => {
    const code = (event.target as Element).closest(".module-inline");
    if (!code) return;
    if (event instanceof KeyboardEvent) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (event.repeat) return;
    } else {
      const selection = getSelection();
      if (!selection?.isCollapsed && selection?.containsNode(code, true))
        return;
    }
    void this.copyText(code.textContent!, code);
  };
}

customElements.define("module-article", ModuleArticle);
