import { notFound } from "next/navigation";
import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminEstimatorConfig } from "@/components/admin-estimator-config";
import { AdminEnquiries } from "@/components/admin-operations";
import { AdminFixedPrices } from "@/components/admin-fixed-prices";
import { requireAdminPage } from "@/lib/admin-page-session";

const modules = {
  enquiries: ["Enquiries", "Review saved estimates and track customer follow-up.", AdminEnquiries],
  "property-types": ["Property types", "Manage property descriptions, layouts and estimate assumptions.", AdminEstimatorConfig, "properties"],
  "project-scopes": ["Project scopes", "Manage the work customers can include in an estimate.", AdminEstimatorConfig, "scopes"],
  packages: ["Packages", "Manage finish packages, inclusions and offer bindings.", AdminEstimatorConfig, "packages"],
  locations: ["Locations", "Manage the location options and their pricing adjustments.", AdminEstimatorConfig, "locations"],
  "quotation-pricing": ["Quotation pricing", "Set fixed prices by property, finish package, location and room.", AdminFixedPrices],
};

export default async function AdminModulePage({ params }) {
  const { module } = await params;
  if (!Object.hasOwn(modules, module)) notFound();
  const path = "/admin/" + module;
  await requireAdminPage(path);
  const [title, description, Panel, section] = modules[module];
  return <AdminFrame path={path}>
    <AdminHeading section={module === "enquiries" ? "Customers" : "Estimator management"} title={title} description={description} />
    <Panel section={section} />
  </AdminFrame>;
}
