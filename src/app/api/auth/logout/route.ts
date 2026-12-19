import { NextResponse } from "next/server";
import { SESSION_COOKIE, getSessionUser } from "@/server/session";
import { audit } from "@/server/audit";

export async function POST() {
  const user = await getSessionUser().catch(() => null);
  if (user) await audit({ userId: user.id, action: "SIGN_OUT" });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
