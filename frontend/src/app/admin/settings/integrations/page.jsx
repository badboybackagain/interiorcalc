import { AdminFrame, AdminHeading, WhatsAppLink } from "@/components/admin-dashboard";
import { requireAdminPage } from "@/lib/admin-page-session";

export default async function AdminIntegrations() {
  const path = "/admin/settings/integrations";
  await requireAdminPage(path);
  return <AdminFrame path={path}>
    <AdminHeading section="Settings" title="Integrations" description="Manage WhatsApp verification for the customer estimator." />
    <WhatsAppLink />
  </AdminFrame>;
}
