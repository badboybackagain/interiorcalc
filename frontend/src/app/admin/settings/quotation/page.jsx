import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminQuotation } from "@/components/admin-quotation";
import { requireAdminPage } from "@/lib/admin-page-session";

const path = "/admin/settings/quotation";

export default async function QuotationSettingsPage() {
  await requireAdminPage(path);
  return <AdminFrame path={path}>
    <AdminHeading section="Administration" title="Quotation template" description="Edit and preview the one-page PDF and WhatsApp message for new verified enquiries." />
    <AdminQuotation />
  </AdminFrame>;
}
