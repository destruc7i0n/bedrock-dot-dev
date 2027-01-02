import { getNavigation } from "@lib/docs/catalog";

export const prerender = true;

export async function GET() {
  const { versions, tags } = await getNavigation();
  return Response.json({ versions, tags });
}
