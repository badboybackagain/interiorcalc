import { cache } from "react";
import { websiteContent } from "./website-content";

export function fetchWebsiteAsset(path) {
  const base = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api/v1").replace(/\/$/, "");
  return fetch(`${base}/website/${path}`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500) });
}

export async function readWebsitePng(request, asset) {
  const version = new URL(request.url).searchParams.get("v");
  if (!version || !/^[a-f0-9]{16}$/.test(version)) return null;
  try {
    const response = await fetchWebsiteAsset(asset);
    if (response.ok && response.headers.get("Content-Type") === "image/png") {
      return new Response(response.body, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Type": "image/png" } });
    }
  } catch {
    // The asset route can return the built-in brand artwork.
  }
  return null;
}

export const getWebsite = cache(async () => {
  try {
    const response = await fetchWebsiteAsset("content");
    if (response.ok) {
      const { data } = await response.json();
      return { content: websiteContent(data?.content), faviconVersion: data?.faviconVersion ?? null, logoVersion: data?.logoVersion ?? null };
    }
  } catch {
    // The marketing content remains available when the estimator API is offline.
  }
  return { content: websiteContent(), faviconVersion: null, logoVersion: null };
});
