import { createAdminHandler } from "@/lib/admin-session";

const handle = createAdminHandler();
async function route(request, { params }) {
  return handle(request, (await params).action.join("/"));
}

export { route as GET, route as POST, route as PUT, route as PATCH };
