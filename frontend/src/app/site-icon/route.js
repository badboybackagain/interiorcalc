import { readWebsitePng } from "@/lib/website-server";

const fallback = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#35291e"/><path d="M16 49V27l16-10 16 10v22H16Zm9 0V33h14v16m-14-8h14" fill="none" stroke="#ead2a9" stroke-width="3" stroke-linejoin="round"/></svg>';
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request) {
  const image = await readWebsitePng(request, "favicon");
  if (image) return image;
  return new Response(fallback, { headers: { ...headers, "Content-Type": "image/svg+xml" } });
}
