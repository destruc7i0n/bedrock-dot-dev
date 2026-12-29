import { isVersion } from "../../versions/helpers";

export function getTitle(text: string) {
  const words = text
    .replaceAll("\r", " ")
    .replaceAll("\n", " ")
    .replaceAll("\t", " ")
    .split(" ")
    .filter(Boolean);
  const end = words.findIndex((w) => w.toLowerCase() === "documentation");
  const title = words
    .slice(0, end < 0 ? words.length : end)
    .map((word) =>
      word.length < 4 && word === word.toUpperCase()
        ? word
        : word[0].toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join(" ");
  const version =
    end >= 0 &&
    words[end + 1]?.toLowerCase() === "version:" &&
    isVersion(words[end + 2])
      ? words[end + 2]
      : "";
  return { version, title };
}
