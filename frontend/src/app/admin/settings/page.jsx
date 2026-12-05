import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminAudit, AdminEstimatorPolicy, AdminPublicContact } from "@/components/admin-operations";
import { requireAdminPage } from "@/lib/admin-page-session";

export default async function AdminSettings() {
  await requireAdminPage("/admin/settings");
  return <AdminFrame path="/admin/settings">
    <AdminHeading section="Administration" title="Settings" description="Manage website contact links, estimate policy, and audit history." />
    <div className="admin-settings-grid admin-settings-panels">
      <AdminPublicContact />
      <AdminEstimatorPolicy />
    </div>
    <AdminAudit />
  </AdminFrame>;
}
