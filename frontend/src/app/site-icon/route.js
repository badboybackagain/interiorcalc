import { readWebsitePng } from "@/lib/website-server";

const fallback = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f7e29a"/><stop offset="52%" stop-color="#dfb252"/><stop offset="100%" stop-color="#a87720"/></linearGradient></defs><path d="M32 4 L56 18 V46 L32 60 L8 46 V18 Z" fill="#111" stroke="#111" stroke-width="6" stroke-linejoin="round"/><path fill="url(#g)" fill-rule="evenodd" d="M14 19 H25.5 C28.5 19 30 20.8 30 23.8 V27.8 C30 29.8 29 31.1 27.2 31.8 C29.2 32.5 30.2 34 30.2 36.2 V40.2 C30.2 43.2 28.5 45 25.5 45 H14 V39.5 H24.2 C24.8 39.5 25.1 39.1 25.1 38.4 V35.6 C25.1 34.8 24.7 34.4 23.8 34.4 H18.5 V29.4 H23.8 C24.6 29.4 25 29 25 28.2 V25.6 C25 24.9 24.7 24.5 24.1 24.5 H14 Z M34 19 H43 C47.2 19 50 22 50 26.5 V37.5 C50 42 47.2 45 43 45 H34 Z M39.5 24.5 V39.5 H42.2 C44 39.5 44.8 38.4 44.8 36.8 V27.2 C44.8 25.6 44 24.5 42.2 24.5 Z"/></svg>';
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request) {
  const image = await readWebsitePng(request, "favicon");
  if (image) return image;
  return new Response(fallback, { headers: { ...headers, "Content-Type": "image/svg+xml" } });
}
