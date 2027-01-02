import { clsx } from "clsx";

import { Tag } from "../types";

export const TAG_STYLES = {
  [Tag.Beta]: {
    border: "border border-yellow-500 bg-yellow-50 dark:border-yellow-600",
    darkBackground: "dark:bg-yellow-600/10",
  },
  [Tag.Stable]: {
    border: "border border-blue-400 bg-blue-50 dark:border-blue-600",
    darkBackground: "dark:bg-blue-600/10",
  },
} as const;

export const getSelectClassName = (tag?: Tag | null) =>
  clsx(
    "w-full rounded-md text-black focus:border-blue-300 focus:ring focus:ring-blue-200/50 dark:bg-dark-gray-900 dark:text-gray-200",
    tag
      ? [TAG_STYLES[tag].border, "font-medium"]
      : "border-gray-300 dark:border-dark-gray-800",
  );
