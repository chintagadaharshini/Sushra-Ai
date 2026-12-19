import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/session";

/** Administrator console. Every other role is sent back to its own dashboard. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/dashboard");
  return children;
}
