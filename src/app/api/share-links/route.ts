import { withPatient } from "@/server/http";
import { createLink, listLinks } from "@/server/share";
export const dynamic = "force-dynamic";
export const GET = withPatient((_, user) => listLinks(user.profile.id));
export const POST = withPatient((req, user) => createLink(req, user.profile.id, user.id));
