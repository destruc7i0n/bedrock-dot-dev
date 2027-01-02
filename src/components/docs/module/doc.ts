import { choose, enableChoices, showFields } from "./choices";
import { TypeInspector } from "./inspector";
import { unquote } from "./values";

// Repeated clicks on a disclosure would select the content that moves under the
// mouse.
function preventToggleSelection(event: MouseEvent) {
  const target = event.target as Element;
  if (
    event.detail > 1 &&
    target.closest("summary") &&
    !target.closest(".module-label")
  )
    event.preventDefault();
}

function enableDefaults(doc: HTMLElement) {
  for (const block of doc.querySelectorAll(
    ".module-meta > span > .module-example",
  )) {
    const label = block.parentElement!;
    const text = block.textContent!;
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    details.className = label.className;
    summary.append(label.firstChild!, text.startsWith("[") ? "[…]" : "{…}");
    block.classList.add("module-long-default");
    details.append(summary, block);
    label.replaceWith(details);
    // Too wide for the column, so it opens below the row. module.css hides it
    // while the details are closed.
    if (details.matches(".module-field > .module-meta > *"))
      details.parentElement!.after(block);
  }
}

function enableExamples(doc: HTMLElement) {
  const { example = "", examples = "" } = doc.dataset;
  for (const samples of doc.querySelectorAll(".module-samples")) {
    if (samples.querySelector(":scope > .toggle")) continue;
    const { length } = samples.querySelectorAll(".module-example");
    const caption = samples.querySelector(":scope > .module-facts > span");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "toggle";
    toggle.ariaExpanded = "false";
    const label = document.createElement("span");
    if (caption) label.append(...caption.cloneNode(true).childNodes);
    else
      label.textContent =
        length > 1 ? examples.replace("{count}", String(length)) : example;
    toggle.append(label);
    samples.prepend(toggle);
  }
}

function toggleExample({ target }: MouseEvent) {
  const toggle = (target as Element).closest(".module-samples > .toggle");
  if (toggle) toggle.ariaExpanded = String(toggle.ariaExpanded === "false");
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

// Reloads and history entries restore their own scroll position.
const [entry] = performance.getEntriesByType(
  "navigation",
) as PerformanceNavigationTiming[];
let restored = entry?.type !== "navigate";
document.addEventListener("astro:before-swap", ({ navigationType }) => {
  restored = navigationType === "traverse";
});

class ModuleDoc extends HTMLElement {
  private listeners?: AbortController;
  private inspector?: TypeInspector;
  private closedForPrint: HTMLDetailsElement[] = [];
  private statusTimer?: ReturnType<typeof setTimeout>;
  private following = false;
  private opened = 0;
  private width = 0;

  connectedCallback() {
    this.listeners = new AbortController();
    this.following = !restored;
    const { signal } = this.listeners;
    this.addEventListener("mousedown", preventToggleSelection, { signal });
    const library = this.querySelector<HTMLElement>(".module-type-library");
    if (library) this.inspector ??= new TypeInspector(this, library);
    this.inspector?.connect(this, signal);
    enableDefaults(this);
    enableExamples(this);
    enableChoices(this);
    // Capture, so both sides are open before <sidebar-content> scrolls.
    const early = { signal, capture: true };
    // astro:page-load waits for every request, even analytics.
    document.addEventListener("DOMContentLoaded", this.reveal, early);
    document.addEventListener("DOMContentLoaded", this.settle, { signal });
    document.addEventListener("astro:page-load", this.reveal, early);
    window.addEventListener("hashchange", this.reveal, early);
    window.addEventListener("hashchange", this.settle, { signal });
    document.addEventListener("astro:page-load", this.settle, { signal });
    window.addEventListener("resize", this.settle, { signal });
    for (const input of ["touchmove", "wheel"])
      window.addEventListener(input, this.unfollow, { signal, passive: true });
    document.addEventListener("click", this.followLink, early);
    window.addEventListener("beforeprint", this.expandForPrint, { signal });
    window.addEventListener("afterprint", this.restoreAfterPrint, { signal });
    for (const code of this.querySelectorAll<HTMLElement>(
      ".module-value:not(button *), .module-field > :not(.module-meta) > .module-label",
    )) {
      code.tabIndex = 0;
      code.setAttribute("role", "button");
      code.title = this.dataset.copy!;
    }
    this.addEventListener("click", toggleExample, { signal });
    this.addEventListener("click", this.selectChoice, { signal });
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
    let opened = false;
    if (target && this.contains(target)) {
      const inspected = this.inspector?.reveal(target);
      showFields(target, this.select);
      opened = openAround(target) || !!inspected;
      if (opened) target.scrollIntoView();
    }
    const link = document.querySelector(
      `sidebar-content .sidebar-id[href="#${encodeURIComponent(id)}"]`,
    );
    return openAround(link) || opened;
  };

  // Sections near the target are only laid out once they come into view, and
  // the page can change width while it opens. Both can move it.
  private settle = ({ type, timeStamp }: Event) => {
    if (type === "hashchange") this.following = !history.state;
    if (type !== "resize") this.opened = timeStamp;
    // Toolbars and keyboards only change the height.
    else if (innerWidth === this.width || timeStamp - this.opened > 3000)
      return;
    this.width = innerWidth;
    const { hash } = location;
    let frames = 5;
    const align = () => {
      if (!this.following || location.hash !== hash) return;
      document.querySelector(":target")?.scrollIntoView();
      if (--frames) requestAnimationFrame(align);
    };
    requestAnimationFrame(align);
  };

  private unfollow = () => {
    // The browser hasn't jumped to the link yet, so there is nothing to leave.
    if (document.querySelector(":target")) this.following = false;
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

  private select = (choice: Element) => {
    this.inspector?.closeChoices(choice);
    choose(choice);
  };

  private selectChoice = ({ target }: MouseEvent) => {
    const choice = (target as Element).closest(
      ".module-choice > button",
    )?.parentElement;
    if (choice) this.select(choice);
  };

  private async copyText(text: string, code: Element, button = code) {
    let copied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      getSelection()?.selectAllChildren(code);
      copied = false;
    }
    const status = this.querySelector(":scope > [role=status]")!;
    status.classList.toggle("sr-only", copied);
    status.textContent = copied ? this.dataset.copied! : this.dataset.selected!;
    clearTimeout(this.statusTimer);
    this.querySelector(".copied")?.classList.remove("copied");
    if (copied) button.classList.add("copied");
    this.statusTimer = setTimeout(() => {
      status.textContent = "";
      button.classList.remove("copied");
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
    const code = (event.target as Element).closest("[role=button]");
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
    void this.copyText(unquote(code.textContent!), code);
  };
}

customElements.define("module-doc", ModuleDoc);
