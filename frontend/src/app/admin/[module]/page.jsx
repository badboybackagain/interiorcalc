import { notFound } from "next/navigation";
import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminEstimatorConfig } from "@/components/admin-estimator-config";
import { AdminEnquiries } from "@/components/admin-operations";
import { AdminPricing } from "@/components/admin-pricing";
import { AdminCatalogue } from "@/components/admin-catalogue";
import { requireAdminPage } from "@/lib/admin-page-session";

const modules = {
  enquiries: ["Enquiries", "Review saved estimates and track customer follow-up.", AdminEnquiries],
  "property-types": ["Property types", "Manage property descriptions, layouts and estimate assumptions.", AdminEstimatorConfig, "properties"],
  "project-scopes": ["Project scopes", "Manage the work customers can include in an estimate.", AdminEstimatorConfig, "scopes"],
  packages: ["Packages", "Manage finish packages, inclusions and offer bindings.", AdminEstimatorConfig, "packages"],
  pricing: ["Pricing", "Manage selling rates, effective dates, revisions and component recipes.", AdminPricing],
  locations: ["Locations", "Manage the location options and their pricing adjustments.", AdminEstimatorConfig, "locations"],
  "materials-and-services": ["Materials and services", "Maintain the catalogue that supports the estimator.", AdminCatalogue],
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
