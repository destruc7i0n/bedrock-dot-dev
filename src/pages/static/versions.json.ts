import { Locale } from "@lib/i18n";
import { getTags } from "@lib/tags";
import { getCompressedVersions } from "@lib/versions/list";

export const prerender = true;

export async function GET() {
  const [versions, tags] = await Promise.all([
    getCompressedVersions(Locale.English),
    getTags(Locale.English),
  ]);
  return Response.json({ versions, tags });
}
