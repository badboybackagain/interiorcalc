import "@fontsource-variable/cormorant";
import "@fontsource-variable/manrope";
import "./globals.css";
import "./estimator.css";
import { getWebsite } from "@/lib/website-server";

export async function generateMetadata() {
  const { content, faviconVersion } = await getWebsite();
  return { title: content.brand.pageTitle, description: content.brand.pageDescription,
    icons: { icon: faviconVersion ? `/site-icon?v=${faviconVersion}` : "/site-icon" } };
}

export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
