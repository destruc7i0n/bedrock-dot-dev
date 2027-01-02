type Copy = (text: string, element: HTMLElement) => void;

// Repeated clicks on a disclosure would select the content that moves under the
// mouse.
export function preventToggleSelection(event: MouseEvent) {
  if (event.detail > 1 && (event.target as Element).closest("summary"))
    event.preventDefault();
}

// Nested links go straight to the definition, so a recursive type cannot open
// previews forever.
export function enableTypes(article: HTMLElement, copy: Copy) {
  const templates = new Map<Element, HTMLElement>();
  for (const link of article.querySelectorAll<HTMLAnchorElement>(
    ".module-type-link",
  )) {
    const field = link.closest(".module-field");
    const title = document.getElementById(
      decodeURIComponent(link.hash.slice(1)),
    );
    const definition = title?.closest("details");
    if (!field || !title || !definition || !article.contains(definition))
      continue;
    if (!templates.has(definition)) {
      const body = document.createElement("div");
      body.className = "module-type-preview";
      const jump = document.createElement("a");
      jump.href = link.href;
      jump.textContent = title.textContent!.replace(/#$/, "") + " ↗";
      jump.setAttribute("data-astro-reload", "");
      body.append(jump);
      for (const child of definition.children)
        if (child.tagName !== "SUMMARY") body.append(child.cloneNode(true));
      body.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
      body.querySelectorAll(".hash-link").forEach((e) => e.remove());
      body
        .querySelectorAll("[aria-expanded]")
        .forEach((e) => e.removeAttribute("aria-expanded"));
      templates.set(definition, body);
    }
    link.setAttribute("aria-expanded", "false");
    link.onclick = (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      const existing = field.querySelector(":scope > .module-type-preview");
      link.setAttribute("aria-expanded", String(!existing));
      if (existing) return existing.remove();
      const panel = templates.get(definition)!.cloneNode(true) as HTMLElement;
      enableChoices(panel, copy);
      field.append(panel);
    };
  }
}

// Keep the raw list for readers without JS. Build interactive rows on demand,
// since one entity page can contain thousands of sound names.
export function enableChoices(article: HTMLElement, copy: Copy) {
  for (const source of article.querySelectorAll<HTMLElement>(
    ".module-choices",
  )) {
    const values = [...source.querySelectorAll("code")]
      .map((code) => {
        const text = code.textContent!;
        return text.startsWith('"') ? String(JSON.parse(text)) : text;
      })
      .sort();
    const picker = document.createElement("details");
    picker.className = "value-picker";
    const summary = document.createElement("summary");
    summary.textContent = values.length + " allowed values";
    picker.append(summary);
    source.replaceWith(picker);
    picker.addEventListener(
      "toggle",
      () => {
        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Filter values";
        search.setAttribute("aria-label", search.placeholder);
        const count = document.createElement("span");
        count.setAttribute("role", "status");
        const tools = document.createElement("div");
        tools.append(search, count);
        const list = document.createElement("div");
        list.className = "value-list";
        picker.append(tools, list);
        const render = () => {
          const q = search.value.trim().toLowerCase();
          const matches = values.filter((v) => v.toLowerCase().includes(q));
          count.textContent = matches.length
            ? matches.length + " / " + values.length
            : "No matches";
          list.replaceChildren(
            ...matches.map((value, i) => {
              const button = document.createElement("button");
              button.type = "button";
              button.tabIndex = i ? -1 : 0;
              button.title = picker
                .closest("module-article")!
                .getAttribute("data-copy")!;
              button.textContent = value;
              return button;
            }),
          );
          list.scrollTop = 0;
        };
        search.oninput = render;
        list.onclick = (event) => {
          const button = (event.target as Element).closest("button");
          if (button) copy(button.textContent!, button);
        };
        list.onkeydown = (event) => {
          const button = event.target as HTMLButtonElement;
          const next =
            event.key === "ArrowDown" || event.key === "ArrowRight"
              ? button.nextElementSibling
              : event.key === "ArrowUp" || event.key === "ArrowLeft"
                ? button.previousElementSibling
                : null;
          if (next instanceof HTMLButtonElement) {
            event.preventDefault();
            button.tabIndex = -1;
            next.tabIndex = 0;
            next.focus();
          }
        };
        render();
      },
      { once: true },
    );
  }
}
