import { AdminWhatsAppSettings } from "@/components/admin-whatsapp-settings";
import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { requireAdminPage } from "@/lib/admin-page-session";
import { whatsappPage } from "@/lib/admin-navigation";

export default async function WhatsAppIntegrationSettingsPage() {
  await requireAdminPage(whatsappPage);
  return <AdminFrame path={whatsappPage}>
    <AdminHeading section="Settings / Integrations" title="WhatsApp Gateway" description="Connect WASMSNext to verify customer WhatsApp numbers before estimates are revealed." />
    <AdminWhatsAppSettings />
  </AdminFrame>;
}
