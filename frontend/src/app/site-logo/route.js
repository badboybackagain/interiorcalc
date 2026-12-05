import { readWebsitePng } from "@/lib/website-server";

export async function GET(request) {
  const image = await readWebsitePng(request, "logo");
  return image ?? new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}
