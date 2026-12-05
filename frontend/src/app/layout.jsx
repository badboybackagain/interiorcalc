import "@fontsource-variable/cormorant";
import "@fontsource-variable/manrope";
import "./globals.css";
import "./estimator.css";

export const metadata = { title: "InteriorCalculator | Interior Cost Estimator",
  description: "Build an indicative interior estimate by property, scope, finish package and location." };

export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
