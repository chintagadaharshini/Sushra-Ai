import { view } from "@/server/share";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  return view(req, typeof data?.token === "string" && data.token.length === 43 ? data.token : "");
}
