import Image from "next/image";
import Link from "next/link";
import { EstimatorIcon } from "@/components/estimator-icon";
import { adminNavigation, whatsappPage } from "@/lib/admin-navigation";
import { getWebsite } from "@/lib/website-server";
import { AdminLogout } from "@/components/admin-login";

const navigationGroups = Map.groupBy(adminNavigation, item => item.group);

export async function AdminBrand({ href, showRole = false }) {
  const { logoVersion } = await getWebsite();
  return <Link href={href} className="admin-brand">
    {logoVersion
      ? <Image className="admin-brand-logo" src={`/site-logo?v=${logoVersion}`} width={48} height={38} alt="" unoptimized />
      : <span className="admin-brand-mark"><EstimatorIcon name="brand" size={21} /></span>}
    <span>InteriorCalculator{showRole && <small>Super Admin</small>}</span>
  </Link>;
}

function Navigation({ path }) {
  return <nav className="admin-navigation" aria-label="Dashboard navigation">
    {[...navigationGroups].map(([group, items]) => <div className="admin-navigation-group" key={group}>
      <p className="admin-navigation-label">{group}</p>
      <ul className="admin-menu" aria-label={group}>
        {items.map(({ href, label, icon }) => {
          const active = path === href || (href === "/admin/settings/integrations" && path === whatsappPage);
          return <li key={href}><Link href={href} prefetch={false} aria-current={active ? "page" : undefined}>
            <EstimatorIcon name={icon} size={18} /><span>{label}</span>
          </Link></li>;
        })}
      </ul>
    </div>)}
  </nav>;
}

export function AdminFrame({ path, children }) {
  const activePage = adminNavigation.find(item => item.href === path);
  return <div className="admin-frame">
    <a className="admin-skip" href="#admin-content">Skip to main content</a>
    <aside className="admin-sidebar">
      <div className="admin-sidebar-brand"><AdminBrand href="/admin" showRole /></div>
      <div className="admin-desktop-nav"><Navigation path={path} /></div>
      <details className="admin-mobile-nav">
        <summary><EstimatorIcon name="menu" size={18} /><span>Dashboard menu</span></summary>
        <Navigation path={path} />
      </details>
    </aside>
    <div className="admin-workspace">
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-header-location"><span>{activePage?.group ?? "Integrations"}</span><strong>{activePage?.label ?? "WhatsApp"}</strong></div>
          <div className="admin-header-actions"><Link href="/calculator">View estimator <EstimatorIcon name="external" size={16} /></Link><AdminLogout /></div>
        </div>
      </header>
      <main id="admin-content" tabIndex={-1} className="admin-content">{children}</main>
    </div>
  </div>;
}

export function AdminHeading({ title, description }) {
  return <div className="admin-page-heading">
    <h1>{title}</h1>{description && <p>{description}</p>}
  </div>;
}

export function WhatsAppLink() {
  return <Link href={whatsappPage} prefetch={false} className="admin-card admin-connection-link">
    <div><h2>WhatsApp Gateway</h2><p>Configure WASMSNext for customer OTP verification and administrator test messages.</p></div>
    <EstimatorIcon name="right" size={21} />
  </Link>;
}
