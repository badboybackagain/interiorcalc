import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminOverviewContent } from "@/components/admin-operations";
import { requireAdminPage } from "@/lib/admin-page-session";

export default async function AdminOverview() {
  await requireAdminPage("/admin");
  return <AdminFrame path="/admin">
    <AdminHeading section="Workspace" title="Overview" description="Review recent enquiries and manage the estimator from one place." />
    <AdminOverviewContent />
  </AdminFrame>;
}
