
import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSessionUser, type SessionUser } from "./session";
import { ApiError } from "./api-error";
import { enforce, RateLimitError } from "./rate-limit";

export { ApiError };

export function json<T>(data: T, init?: number | ResponseInit) {
  const res = NextResponse.json(
    data,
    typeof init === "number" ? { status: init } : init
  );

  res.headers.set("Cache-Control", "no-store");

  return res;
}

// Known static routes only. Never log record or patient IDs.
const SAFE_ROUTES = new Set([
  "/api/activity",
  "/api/admin/audit",
  "/api/admin/summary",
  "/api/appointments",
  "/api/assistant/interpret",
  "/api/audit",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/register",
  "/api/care/directory",
  "/api/care/patients",
  "/api/care/register-patient",
  "/api/consents",
  "/api/diary",
  "/api/facilities",
  "/api/health",
  "/api/integration/status",
  "/api/me",
  "/api/preferences",
  "/api/records",
  "/api/reports",
  "/api/tasks",
  "/api/timeline",
  "/api/trends",
  "/api/tts",
  "/api/voice-agent/offer",
  "/api/voice-agent/session",
  "/api/voice-agent/status",
]);

function safeRoute(req: Request): string {
  try {
    const path = new URL(req.url).pathname;

    if (SAFE_ROUTES.has(path)) {
      return path;
    }

    if (/^\/api\/records\/[^/]+\/explain$/.test(path))
      return "/api/records/[id]/explain";

    if (/^\/api\/records\/[^/]+\/fhir$/.test(path))
      return "/api/records/[id]/fhir";

    if (/^\/api\/records\/[^/]+$/.test(path))
      return "/api/records/[id]";

    if (/^\/api\/appointments\/[^/]+$/.test(path))
      return "/api/appointments/[id]";

    if (/^\/api\/tasks\/[^/]+$/.test(path))
      return "/api/tasks/[id]";

    if (/^\/api\/reports\/[^/]+\/confirm$/.test(path))
      return "/api/reports/[id]/confirm";

    if (/^\/api\/reports\/[^/]+\/discard$/.test(path))
      return "/api/reports/[id]/discard";

    if (/^\/api\/reports\/[^/]+\/file$/.test(path))
      return "/api/reports/[id]/file";

    if (/^\/api\/reports\/[^/]+$/.test(path))
      return "/api/reports/[id]";

    if (/^\/api\/care\/patients\/[^/]+\/records$/.test(path))
      return "/api/care/patients/[id]/records";

    if (/^\/api\/care\/patients\/[^/]+\/tasks$/.test(path))
      return "/api/care/patients/[id]/tasks";

    return "unknown-api-route";

  } catch {
    return "unknown-api-route";
  }
}

// Only recognised technical error codes are logged.
function safeErrorCode(err: unknown): string {
  const e = err as {
    code?: unknown;
    cause?: { code?: unknown };
  } | null;

  const code = e?.code ?? e?.cause?.code;

  if (typeof code !== "string") return "UNKNOWN";

  const knownCodes = [
    "ECONNRESET",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "ENOTFOUND",
    "EPIPE",
    "UND_ERR_ABORTED",
    "UND_ERR_CONNECT_TIMEOUT",
    "ABORT_ERR",
  ];

  if (/^P\d{4}$/.test(code) || knownCodes.includes(code)) {
    return code;
  }

  return "UNKNOWN";
}
export async function readRequestJson(req: Request) {
  try {
    return await req.json();
  } catch (err) {
    if (
      req.signal.aborted &&
      safeErrorCode(err) === "ECONNRESET"
    ) {
      console.info(
        "[api] request cancelled:",
        safeRoute(req)
      );

      throw new ApiError(
        499,
        "Client closed request",
        "CLIENT_ABORTED"
      );
    }

    if (err instanceof SyntaxError) {
      throw new ApiError(
        400,
        "Invalid JSON request",
        "INVALID_JSON"
      );
    }

    throw err;
  }
}
function safeErrorName(err: unknown): string {
  const name = err instanceof Error ? err.name : "Error";

  const allowed = [
    "Error",
    "TypeError",
    "SyntaxError",
    "AbortError",
    "TimeoutError",
    "PrismaClientKnownRequestError",
    "PrismaClientUnknownRequestError",
    "PrismaClientInitializationError",
    "PrismaClientValidationError",
  ];

  return allowed.includes(name) ? name : "OtherError";
}

/** Records a refused request (wrong role / rate limited). Never throws; stores the route, not its content. */
async function auditDenied(userId: string, action: "ACCESS_DENIED" | "RATE_LIMITED", req: Request) {
  try {
    const { audit } = await import("./audit");
    await audit({ userId, action, entity: safeRoute(req), outcome: "DENIED" });
  } catch {
    /* never let auditing change the response */
  }
}

type Handler<C> = (
  req: Request,
  user: SessionUser,
  ctx: C
) => Promise<Response>;

type PatientUser = SessionUser & {
  profile: NonNullable<SessionUser["profile"]>;
};

export function withAuth<C = unknown>(
  handler: Handler<C>,
  roles?: SessionUser["role"][]
) {
  return async (req: Request, ctx: C) => {
    const startedAt = Date.now();

    let phase = "session";

    try {
      const user = await getSessionUser();

      if (!user) {
        return json({
          error: "Not signed in",
          code: "UNAUTHENTICATED",
        }, 401);
      }

      phase = "authorization";

      if (roles && !roles.includes(user.role)) {
        await auditDenied(user.id, "ACCESS_DENIED", req);
        return json({
          error: "Not allowed for your account type",
          code: "FORBIDDEN",
        }, 403);
      }

      // Central rate limit for every authenticated endpoint (per user, separate read/write budgets).
      phase = "rate-limit";
      try {
        enforce(req.method === "GET" || req.method === "HEAD" ? "apiRead" : "apiWrite", user.id);
      } catch (e) {
        if (e instanceof RateLimitError) await auditDenied(user.id, "RATE_LIMITED", req);
        throw e;
      }

      phase = "handler";

      return await handler(req, user, ctx);

    } catch (err) {
      if (err instanceof ApiError) {
        const retryAfter = (
          err as ApiError & { retryAfter?: number }
        ).retryAfter;

        return json(
          { error: err.message, code: err.code },
          retryAfter
            ? {
                status: err.status,
                headers: {
                  "Retry-After": String(retryAfter),
                },
              }
            : err.status
        );
      }

      if (err instanceof ZodError) {
        return json({
          error: "Invalid request",
          code: "VALIDATION",
          issues: err.issues.map((i) => ({
            path: i.path,
            message: i.message,
          })),
        }, 400);
      }

      // Privacy-safe diagnostics.
      // No request body, query, token, patient ID,
      // error message or raw stack trace.
      console.error(
        "[api] unhandled error:",
        JSON.stringify({
          timestamp: new Date().toISOString(),
          method: [
            "GET", "POST", "PUT", "PATCH",
            "DELETE", "HEAD", "OPTIONS"
          ].includes(req.method)
            ? req.method
            : "OTHER",
          route: safeRoute(req),
          phase,
          errorType: safeErrorName(err),
          errorCode: safeErrorCode(err),
          aborted: req.signal.aborted,
          status: 500,
          durationMs: Date.now() - startedAt,
        })
      );

      return json({
        error: "Internal error",
        code: "INTERNAL",
      }, 500);
    }
  };
}

export function withPatient<C = unknown>(
  handler: (
    req: Request,
    user: PatientUser,
    ctx: C
  ) => Promise<Response>
) {
  return withAuth<C>(
    (req, user, ctx) =>
      handler(req, user as PatientUser, ctx),
    ["PATIENT"]
  );
}

/** Administrator-only endpoints (audit log, user directory). Admins never see clinical data. */
export function withAdmin<C = unknown>(handler: Handler<C>) {
  return withAuth<C>(handler, ["ADMIN"]);
}
