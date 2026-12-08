import Image from "next/image";
import Link from "next/link";
import { EstimatorIcon } from "@/components/estimator-icon";
import { EstimatorJumpLink } from "@/components/estimator-jump-link";
import { ScrollRevealObserver } from "@/components/scroll-reveal-observer";
import { SiteContactDetails } from "@/components/site-contact-details";
import { SiteContactMenu } from "@/components/site-contact-menu";
import { getWebsite } from "@/lib/website-server";

function Brand({ brand, logoVersion, footer = false }) {
  return <span className={footer ? "site-brand site-brand--footer" : "site-brand"}>
    {logoVersion ? <Image className="site-brand-logo" src={`/site-logo?v=${logoVersion}`} alt="" width={144} height={48} unoptimized />
      : <>
        <span className="site-mark"><EstimatorIcon name="brand" size={footer ? 24 : 22} /></span>
        <span className="site-brand-copy"><span>{brand.name}</span><small>{brand.tagline}</small></span>
      </>}
  </span>;
}

function SiteHeader({ brand, logoVersion, hasFaq, contact }) {
  return <header className="site-header"><nav className="shell nav" aria-label="Main navigation">
    <Link className="site-brand-link" href="/calculator" aria-label={brand.name + " home"}><Brand brand={brand} logoVersion={logoVersion} /></Link>
    <div className="estimator-nav">
      <EstimatorJumpLink>Estimate</EstimatorJumpLink>
      <Link href="/calculator#services">Services</Link>
      <Link href="/calculator#price-guide">Price guide</Link>
      {hasFaq && <Link href="/calculator#common-questions">FAQs</Link>}
      <SiteContactMenu contact={contact} />
    </div>
    <EstimatorJumpLink className="nav-cta" aria-label="Get an estimate"><span>Get an estimate</span><EstimatorIcon name="right" size={17} /></EstimatorJumpLink>
  </nav></header>;
}

function SiteFooter({ brand, footer, logoVersion, hasFaq }) {
  const links = footer.navigation;
  return <footer className="site-footer scroll-reveal">
    <div className="shell footer-main scroll-reveal">
      <div className="footer-intro">
        <Link className="site-brand-link" href="/calculator" aria-label={brand.name + " home"}><Brand brand={brand} logoVersion={logoVersion} footer /></Link>
        {footer.description && <p>{footer.description}</p>}
        <h2>{footer.title}</h2>
        <EstimatorJumpLink className="footer-cta">{links.cta} <EstimatorIcon name="right" size={16} /></EstimatorJumpLink>
      </div>
      <div className="footer-links">
        <div><h3>{links.explore}</h3><EstimatorJumpLink>{links.estimate}</EstimatorJumpLink><Link href="/calculator#services">{links.services}</Link><Link href="/calculator#price-guide">{links.pricing}</Link>{hasFaq && <Link href="/calculator#common-questions">{links.faq}</Link>}</div>
        <div><h3>{links.planning}</h3><Link href="/calculator#how-it-works">{links.guide}</Link><Link href="/calculator#price-guide">{links.packages}</Link><EstimatorJumpLink>{links.scope}</EstimatorJumpLink></div>
        <div id="find-us" className="footer-find-us">
          <h3>{footer.findUs.title}</h3>
          <SiteContactDetails contact={footer.findUs} />
        </div>
      </div>
    </div>
    <div className="shell footer-bottom scroll-reveal">
      <span>© {new Date().getFullYear()} {brand.name}</span>
      {footer.note && <span>{footer.note}</span>}
    </div>
  </footer>;
}

export default async function SiteLayout({ children }) {
  const { content, logoVersion } = await getWebsite();
  return <>
    <SiteHeader brand={content.brand} logoVersion={logoVersion} hasFaq={content.faq.length > 0} contact={content.footer.findUs} />
    <main className="shell">{children}</main>
    <SiteFooter brand={content.brand} footer={content.footer} logoVersion={logoVersion} hasFaq={content.faq.length > 0} />
    <ScrollRevealObserver />
  </>;
}
