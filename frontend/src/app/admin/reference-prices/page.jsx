import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminReferencePrices } from "@/components/admin-reference-prices";
import { requireAdminPage } from "@/lib/admin-page-session";

const path = "/admin/reference-prices";

export default async function ReferencePricesPage() {
  await requireAdminPage(path);
  return <AdminFrame path={path}>
    <AdminHeading section="Estimator" title="Reference prices" description="Publish the minimum and maximum amounts shown in the public price guide." />
    <AdminReferencePrices />
  </AdminFrame>;
}
