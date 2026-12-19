// R4: role-based access, validation, rate limiting, audit trail. No database needed (session, audit and DB are mocked).
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, audited: [] as Record<string, unknown>[], events: [] as unknown[] }));

vi.mock("@/server/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/server/audit", () => ({ audit: async (e: Record<string, unknown>) => void state.audited.push(e) }));
vi.mock("@/server/db", () => ({
  prisma: { auditEvent: { findMany: async () => state.events } },
}));

import { json, withAuth, withAdmin, readRequestJson } from "@/server/http";
import { resetRateLimits } from "@/server/rate-limit";
import { GET as adminAudit } from "@/app/api/admin/audit/route";
import { z } from "zod";

const as = (role: string | null) => { state.user = role ? { id: `u-${role}`, role } : null; };
const get = (path = "/api/x") => new Request(`http://localhost${path}`);
const post = (path = "/api/x", body: unknown = {}) => new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });

beforeEach(() => { resetRateLimits(); state.audited = []; state.events = []; as(null); });

describe("R4.1 roles: 401 when signed out, 403 for the wrong role", () => {
  const doctorOnly = withAuth(async () => json({ ok: true }), ["DOCTOR"]);
  it("returns 401 with no session", async () => {
    expect((await doctorOnly(get(), undefined)).status).toBe(401);
  });
  it.each(["PATIENT", "ASHA", "ADMIN"])("%s gets 403 on a doctor-only action", async (role) => {
    as(role);
    const r = await doctorOnly(get(), undefined);
    expect(r.status).toBe(403);
    expect((await r.json()).code).toBe("FORBIDDEN");
  });
  it("the right role is allowed", async () => {
    as("DOCTOR");
    expect((await doctorOnly(get(), undefined)).status).toBe(200);
  });
  it.each(["PATIENT", "DOCTOR", "ASHA"])("%s cannot call the admin audit API (403) and nothing is returned", async (role) => {
    as(role);
    state.events = [{ id: "e1" }];
    const r = await adminAudit(get("/api/admin/audit"), undefined);
    expect(r.status).toBe(403);
    expect(JSON.stringify(await r.json())).not.toContain("e1");
  });
  it("a refused request is written to the audit log as DENIED with the route, not the content", async () => {
    as("PATIENT");
    await adminAudit(get("/api/admin/audit?outcome=DENIED"), undefined);
    expect(state.audited).toEqual([{ userId: "u-PATIENT", action: "ACCESS_DENIED", entity: "/api/admin/audit", outcome: "DENIED" }]);
  });
});

describe("R4.2 validation and rate limiting", () => {
  it("admin can read the audit log; response has name/role/action/time/outcome only", async () => {
    as("ADMIN");
    state.events = [{ id: "e1", action: "SIGN_IN", entity: null, channel: "UI", outcome: "SUCCESS", createdAt: new Date("2026-12-19T10:00:00Z"), user: { displayName: "Padma", role: "ASHA" } }];
    const r = await adminAudit(get("/api/admin/audit?limit=10"), undefined);
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(Object.keys(body.events[0]).sort()).toEqual(["action", "channel", "entity", "id", "outcome", "role", "time", "user"]);
    expect(JSON.stringify(body)).not.toMatch(/email|password|phone/i);
  });
  it("rejects bad query values with 400, not a crash", async () => {
    as("ADMIN");
    for (const q of ["limit=0", "limit=9999", "outcome=MAYBE", "action=drop table", "role=ROOT", "evil=1"]) {
      expect((await adminAudit(get(`/api/admin/audit?${q}`), undefined)).status, q).toBe(400);
    }
  });
  it("malformed JSON gives 400 and invalid fields give 400 with field issues", async () => {
    as("PATIENT");
    const h = withAuth(async (req) => { z.object({ n: z.number() }).strict().parse(await readRequestJson(req)); return json({ ok: true }); });
    expect((await h(new Request("http://localhost/api/x", { method: "POST", body: "{bad" }), undefined)).status).toBe(400);
    const r = await h(post("/api/x", { n: "x" }), undefined);
    expect(r.status).toBe(400);
    expect((await r.json()).code).toBe("VALIDATION");
  });
  it("an unexpected error returns a generic 500 without internals", async () => {
    as("PATIENT");
    const h = withAuth(async () => { throw new Error("secret connection string postgres://u:p@h/db"); });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await h(get(), undefined);
    expect(r.status).toBe(500);
    const text = JSON.stringify(await r.json()) + JSON.stringify(spy.mock.calls);
    expect(text).not.toContain("postgres://");
    spy.mockRestore();
  });
  it("writes are limited to 60 per minute per user, then 429 with Retry-After", async () => {
    as("PATIENT");
    const h = withAuth(async () => json({ ok: true }));
    for (let i = 0; i < 60; i++) expect((await h(post(), undefined)).status).toBe(200);
    const r = await h(post(), undefined);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await r.json()).code).toBe("RATE_LIMITED");
    expect(state.audited.at(-1)).toMatchObject({ action: "RATE_LIMITED", outcome: "DENIED" });
  });
  it("the limit is per user: another user is unaffected", async () => {
    const h = withAuth(async () => json({ ok: true }));
    as("PATIENT");
    for (let i = 0; i < 61; i++) await h(post(), undefined);
    as("DOCTOR");
    expect((await h(post(), undefined)).status).toBe(200);
  });
  it("reads have a separate, larger budget (300/min)", async () => {
    as("PATIENT");
    const h = withAuth(async () => json({ ok: true }));
    for (let i = 0; i < 300; i++) expect((await h(get(), undefined)).status).toBe(200);
    expect((await h(get(), undefined)).status).toBe(429);
  });
  it("withAdmin is the same as roles ['ADMIN']", async () => {
    const h = withAdmin(async () => json({ ok: true }));
    as("DOCTOR"); expect((await h(get(), undefined)).status).toBe(403);
    as("ADMIN"); expect((await h(get(), undefined)).status).toBe(200);
  });
});
