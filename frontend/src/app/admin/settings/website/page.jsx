import { AdminFrame, AdminHeading } from "@/components/admin-dashboard";
import { AdminWebsite } from "@/components/admin-website";
import { requireAdminPage } from "@/lib/admin-page-session";

const path = "/admin/settings/website";

export default async function AdminWebsiteSettings() {
  await requireAdminPage(path);
  return <AdminFrame path={path}>
    <AdminHeading section="Administration" title="Website content" description="Update public text, images, reviews and the browser tab icon." />
    <AdminWebsite />
  </AdminFrame>;
}
