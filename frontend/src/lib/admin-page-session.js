import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCookie, checkAdminSession, loginTarget } from "./admin-session";

export const currentAdminSession = cache(async () => checkAdminSession((await cookies()).get(adminCookie)?.value));

export async function requireAdminPage(path) {
  const state = await currentAdminSession();
  if (state === "authorized") return;
  const query = new URLSearchParams({ next: loginTarget(path) });
  if (state === "unavailable") query.set("reason", "unavailable");
  redirect("/admin/login?" + query.toString());
}
