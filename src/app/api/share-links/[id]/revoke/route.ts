import { withPatient } from "@/server/http";
import { requireScreen, revokeLink } from "@/server/share";
export const POST = withPatient<{ params: Promise<{ id: string }> }>(async (req, user, ctx) => {
  requireScreen(req);
  return revokeLink((await ctx.params).id, user.profile.id, user.id);
});
