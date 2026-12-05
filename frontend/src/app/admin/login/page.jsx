import Link from "next/link";
import { redirect } from "next/navigation";
import { EstimatorIcon } from "@/components/estimator-icon";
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
      <Link className="admin-brand" href="/calculator">
        <span className="admin-brand-mark"><EstimatorIcon name="brand" size={22} /></span><span>InteriorCalculator</span>
      </Link>
      <h1 id="admin-login-title">Super Admin sign in</h1>
      <p>Use your designated Supabase account to manage the estimator.</p>
      <AdminLogin destination={destination} serviceUnavailable={state === "unavailable" || query?.reason === "unavailable"} />
    </section>
  </main>;
}
