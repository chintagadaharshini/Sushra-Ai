import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect("/share#" + (/^[\w-]{43}$/.test(token) ? token : "invalid"));
}
