import type { APIRoute } from "astro";
import { experimental_getFontFileURL, fontData } from "astro:assets";

import { Renderer } from "takumi-js/node";
import { ImageResponse } from "takumi-js/response";

import { OgCard } from "@components/og-card";

import { Locale } from "@lib/i18n";
import { getOgIconName } from "@lib/og-image";
import { getTags } from "@lib/tags";
import { Tag } from "@lib/types";
import { isVersion } from "@lib/versions/helpers";

export const prerender = false;

const icons = import.meta.glob<string>("/assets/og/*.png", {
  eager: true,
  query: "?inline",
  import: "default",
});

const getIcon = (file: string): string | undefined =>
  icons[`/assets/og/${getOgIconName(file)}.png`];

const SIZE = { width: 1200, height: 630 };

const OG_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";

const TITLE_MAX_LENGTH = 48;

// built once so warm invocations reuse the parsed fonts
let rendererPromise: Promise<Renderer> | null = null;

const getRenderer = (requestUrl: URL) => {
  rendererPromise ??= (async () => {
    const renderer = new Renderer();

    const fonts = fontData["--font-inter"];
    if (!fonts?.length)
      throw new Error("Inter is not configured in Astro fonts");

    await Promise.all(
      fonts.map(async (font) => {
        const source = font.src.find((source) => "url" in source);
        if (!source || !("url" in source))
          throw new Error("Inter font file is missing");
        const response = await fetch(
          experimental_getFontFileURL(source.url, requestUrl),
        );
        if (!response.ok)
          throw new Error(`Could not load Inter font: ${response.status}`);
        await renderer.registerFont({
          name: "Inter",
          data: await response.arrayBuffer(),
          weight: font.weight ? Number.parseInt(font.weight, 10) : undefined,
          style: font.style ?? "normal",
        });
      }),
    );

    return renderer;
  })().catch((e) => {
    // don't poison every later request
    rendererPromise = null;
    throw e;
  });

  return rendererPromise;
};

const resolveVersion = (
  versionParam: string | null,
  tags: { stable: string[]; beta: string[] },
) => {
  switch (versionParam) {
    case Tag.Stable:
      return { taggedVersion: Tag.Stable, version: tags.stable[1] };
    case Tag.Beta:
      return { taggedVersion: Tag.Beta, version: tags.beta[1] };
    case null:
      return { taggedVersion: null, version: null };
    default:
      if (!isVersion(versionParam)) return null;
      return { taggedVersion: null, version: versionParam };
  }
};

export const GET: APIRoute = async ({ request, url }) => {
  try {
    const tags = await getTags(Locale.English);

    const { searchParams } = new URL(request.url);
    const file = searchParams.get("file")?.slice(0, TITLE_MAX_LENGTH) ?? "";

    const resolved = resolveVersion(searchParams.get("version"), tags);
    if (!resolved) return new Response("Invalid version", { status: 400 });

    const renderer = await getRenderer(url);
    const image = new ImageResponse(OgCard({ file, getIcon, ...resolved }), {
      ...SIZE,
      renderer,
      headers: { "cache-control": OG_CACHE_CONTROL },
    });

    // takumi renders in the body stream, so a failure would ship a broken 200
    await image.ready;

    return image;
  } catch (e: unknown) {
    const errorMessage = e instanceof Error ? e.message : String(e);
    console.log(`error: ${errorMessage}`);
    return new Response(`Failed to generate the image`, {
      status: 500,
    });
  }
};
