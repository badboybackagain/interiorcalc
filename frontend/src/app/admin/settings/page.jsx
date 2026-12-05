import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminAudit, AdminEstimatorPolicy } from "@/components/admin-operations";
import { requireAdminPage } from "@/lib/admin-page-session";

export default async function AdminSettings() {
  await requireAdminPage("/admin/settings");
  return <AdminFrame path="/admin/settings">
    <AdminHeading section="Administration" title="Settings" description="Manage the estimate policy and review recorded changes." />
    <AdminEstimatorPolicy />
    <AdminAudit />
  </AdminFrame>;
}
