export function choose(choice: Element) {
  for (const other of choice.parentElement!.children)
    if (other.matches(".module-choice")) {
      other.classList.toggle("selected", other === choice);
      const button = other.querySelector(":scope > button");
      if (button) button.ariaPressed = String(other === choice);
    }
}

export function enableChoices(doc: HTMLElement) {
  for (const code of doc.querySelectorAll(".module-choice > code")) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = code.textContent;
    button.ariaPressed = String(code.parentElement!.matches(".selected"));
    code.replaceWith(button);
  }
}

export function showFields(
  target: Element | null,
  select: (choice: Element) => void,
) {
  let fields = target?.closest(".module-fields");
  while (fields) {
    const owner = fields.parentElement!;
    const choice = owner.querySelector(
      ":scope > .module-choices > .module-choice.with-fields",
    );
    if (choice) select(choice);
    fields = owner.closest(".module-fields");
  }
}
