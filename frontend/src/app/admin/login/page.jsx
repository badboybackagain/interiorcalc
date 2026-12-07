import { redirect } from "next/navigation";
import { AdminBrand } from "@/components/admin-dashboard";
import { AdminLogin } from "@/components/admin-login";
import { loginTarget } from "@/lib/admin-session";
import { currentAdminSession } from "@/lib/admin-page-session";

export default async function AdminLoginPage({ searchParams }) {
  const query = await searchParams;
  const destination = loginTarget(query?.next);
  const state = await currentAdminSession();
  if (state === "authorized") redirect(destination);
  return <main className="admin-login">
    <section className="admin-card admin-login-card" aria-labelledby="admin-login-title">
      <AdminBrand href="/calculator" />
      <h1 id="admin-login-title">Super Admin sign in</h1>
      <p>Use your designated Supabase account to manage the estimator.</p>
      <AdminLogin destination={destination} serviceUnavailable={state === "unavailable" || query?.reason === "unavailable"} />
    </section>
  </main>;
}
