import { view } from "@/server/share";
export const dynamic = "force-dynamic";
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  return view(req, (await ctx.params).token);
}
