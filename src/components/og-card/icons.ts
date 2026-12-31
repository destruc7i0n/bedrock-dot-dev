import { getOgIconName } from "@lib/og-image";

const icons = import.meta.glob<string>("/assets/og/*.png", {
  eager: true,
  query: "?inline",
  import: "default",
});

export const getIcon = (file: string): string | undefined =>
  icons[`/assets/og/${getOgIconName(file)}.png`];
