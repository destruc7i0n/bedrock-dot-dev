import { persistentAtom } from "@nanostores/persistent";
import { atom } from "nanostores";

import { MOBILE_BREAKPOINT } from "@lib/constants/breakpoints";

const isMobile =
  typeof window !== "undefined" &&
  window.matchMedia(`(width < ${MOBILE_BREAKPOINT}px)`).matches;

// On mobile it covers the page and locks scrolling, so every visit starts with
// it closed.
export const sidebarOpen = isMobile
  ? atom(false)
  : persistentAtom<boolean>("sidebar", true, {
      encode: (value) => String(value),
      decode: (str) => str === "true",
    });
