import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { sessionSecretProblem, signSession, verifyPassword } from "@/server/crypto";
import { SESSION_COOKIE } from "@/server/session";
import { audit } from "@/server/audit";
import { blockedFor, clear, clientIp, hit, RateLimitError } from "@/server/rate-limit";
import { ACCOUNT_ROLES, ROLE_LABEL, type AccountRole } from "@/lib/domain";

const schema = z
  .object({
    identifier: z.string().trim().min(3).max(120), // email or 10-digit mobile
    password: z.string().min(1).max(200),
    role: z.enum(ACCOUNT_ROLES).optional(),
  })
  .strict();

export async function POST(req: Request) {
  const misconfigured = sessionSecretProblem();
  if (misconfigured) {
    console.error(`[auth] ${misconfigured}`);
    return NextResponse.json({ error: "Sign-in is temporarily unavailable: the server is missing its session secret. Please contact the team.", code: "SERVER_MISCONFIGURED" }, { status: 503 });
  }
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter your email or mobile number and password." }, { status: 400 });
  const id = body.data.identifier.toLowerCase();
  const ip = clientIp(req);
  // Brute-force protection: failed attempts are limited per IP and per account.
  const wait = Math.max(blockedFor("loginFailIp", ip), blockedFor("loginFailAccount", id));
  if (wait > 0) {
    console.warn("[auth] sign-in rate limited"); // no identifier or IP in logs
    const e = new RateLimitError(wait);
    return NextResponse.json({ error: e.message, code: e.code }, { status: 429, headers: { "Retry-After": String(wait) } });
  }
  const user = await prisma.user.findFirst({ where: /^\d{10}$/.test(id) ? { phone: id } : { email: id } });
  if (!user || !verifyPassword(body.data.password, user.passwordHash)) {
    hit("loginFailIp", ip);
    hit("loginFailAccount", id);
    // Failed attempts on a real account are visible to the admin (nothing is stored for unknown identifiers).
    if (user) await audit({ userId: user.id, action: "SIGN_IN_FAILED", outcome: "FAILED" });
    return NextResponse.json({ error: "Incorrect email/mobile number or password." }, { status: 401 });
  }
  clear("loginFailAccount", id);
  if (body.data.role && body.data.role !== user.role) {
    await audit({ userId: user.id, action: "SIGN_IN_ROLE_MISMATCH", outcome: "DENIED" });
    return NextResponse.json(
      { error: `This account is registered as ${ROLE_LABEL[user.role as AccountRole]}. Choose the “${ROLE_LABEL[user.role as AccountRole]}” tab to sign in.`, code: "ROLE_MISMATCH" },
      { status: 403 },
    );
  }
  await audit({ userId: user.id, action: "SIGN_IN", outcome: "SUCCESS" });
  const res = NextResponse.json({ ok: true, role: user.role });
  res.cookies.set(SESSION_COOKIE, signSession(user.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
  return res;
}
