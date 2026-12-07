import { fileURLToPath } from "node:url";
import { backendUrl } from "./src/lib/backend-url.js";

const config = {
  images: { unoptimized: true },
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  async rewrites() {
    if (process.env.VERCEL) return [];
    return [{ source: "/api/v1/:path*", destination: backendUrl("/:path*") }];
  },
};
export default config;
