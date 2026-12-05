import Link from "next/link";
import { EstimatorIcon } from "@/components/estimator-icon";
import { ScrollRevealObserver } from "@/components/scroll-reveal-observer";

function Brand({ footer = false }) {
  return <span className={footer ? "site-brand site-brand--footer" : "site-brand"}>
    <span className="site-mark"><EstimatorIcon name="brand" size={footer ? 24 : 22} /></span>
    <span className="site-brand-copy"><span>InteriorCalculator</span><small>Interior cost estimator</small></span>
  </span>;
}

function SiteHeader() {
  return <header className="site-header"><nav className="shell nav" aria-label="Main navigation">
    <Link className="site-brand-link" href="/calculator" aria-label="InteriorCalculator home"><Brand /></Link>
    <div className="estimator-nav">
      <Link href="/calculator#estimator-workflow">Estimate</Link>
      <Link href="/calculator#services">Services</Link>
      <Link href="/calculator#price-guide">Price guide</Link>
      <Link href="/calculator#common-questions">FAQs</Link>
    </div>
    <Link className="nav-cta" href="/calculator#estimator-workflow" aria-label="Get an estimate"><span>Get an estimate</span><EstimatorIcon name="right" size={17} /></Link>
  </nav></header>;
}

function SiteFooter() {
  return <footer className="site-footer scroll-reveal">
    <div className="shell footer-main scroll-reveal">
      <div className="footer-intro">
        <Link className="site-brand-link" href="/calculator"><Brand footer /></Link>
        <h2>Start with a clearer view of your project.</h2>
        <p>Explore an indicative range, compare finish packages and see what shapes your estimate.</p>
        <Link className="footer-cta" href="/calculator#estimator-workflow">Build your estimate <EstimatorIcon name="right" size={16} /></Link>
      </div>
      <div className="footer-links">
        <div><h3>Explore</h3><Link href="/calculator#estimator-workflow">Cost estimator</Link><Link href="/calculator#services">Services</Link><Link href="/calculator#price-guide">Price guide</Link><Link href="/calculator#common-questions">Common questions</Link></div>
        <div><h3>Plan with clarity</h3><Link href="/calculator#how-it-works">How estimates work</Link><Link href="/calculator#price-guide">Finish packages</Link><Link href="/calculator#estimator-workflow">Choose your scope</Link></div>
      </div>
    </div>
    <div className="shell footer-bottom scroll-reveal">
      <span>© {new Date().getFullYear()} InteriorCalculator</span>
      <span>Indicative ranges only. Final pricing depends on confirmed scope and site measurements.</span>
    </div>
  </footer>;
}

export default function SiteLayout({ children }) {
  return <>
    <SiteHeader />
    <main className="shell">{children}</main>
    <SiteFooter />
    <ScrollRevealObserver />
  </>;
}
