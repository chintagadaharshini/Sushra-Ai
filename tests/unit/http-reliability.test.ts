
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/session", () => ({
  getSessionUser: async () => ({
    id: "test-user",
    role: "PATIENT",
  }),
}));

import {
  ApiError,
  readRequestJson,
  withAuth,
  json,
} from "@/server/http";

describe("API request reliability", () => {

  it("reads valid JSON", async () => {
    const req = new Request(
      "http://localhost/api/audit",
      {
        method: "POST",
        body: JSON.stringify({ action: "TEST" }),
      }
    );

    expect(await readRequestJson(req))
      .toEqual({ action: "TEST" });
  });

  it("returns 400 for malformed JSON", async () => {
    const handler = withAuth(async (req) => {
      await readRequestJson(req);
      return json({ ok: true });
    });

    const req = new Request(
      "http://localhost/api/audit",
      {
        method: "POST",
        body: "{invalid",
      }
    );

    const res = await handler(req, undefined);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: "INVALID_JSON",
    });
  });

  it("classifies an aborted connection as 499", async () => {
    const controller = new AbortController();

    const req = new Request(
      "http://localhost/api/audit",
      {
        method: "POST",
        signal: controller.signal,
      }
    );

    controller.abort();

    vi.spyOn(req, "json").mockRejectedValue(
      Object.assign(new Error("Connection reset"), {
        code: "ECONNRESET",
      })
    );

    await expect(readRequestJson(req))
      .rejects.toMatchObject({
        status: 499,
        code: "CLIENT_ABORTED",
      });
  });

  it("does not hide a genuine connection error", async () => {
    const req = new Request(
      "http://localhost/api/tts",
      { method: "POST" }
    );

    const failure = Object.assign(
      new Error("Connection reset"),
      { code: "ECONNRESET" }
    );

    vi.spyOn(req, "json").mockRejectedValue(failure);

    await expect(readRequestJson(req))
      .rejects.toBe(failure);
  });

  it("preserves existing API error responses", async () => {
    const handler = withAuth(async () => {
      throw new ApiError(
        403,
        "Not allowed",
        "FORBIDDEN"
      );
    });

    const req = new Request(
      "http://localhost/api/audit"
    );

    const res = await handler(req, undefined);

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("returns safe JSON for unexpected failures", async () => {
    const spy = vi.spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      const handler = withAuth(async () => {
        throw new Error("PRIVATE_TEST_MESSAGE");
      });

      const req = new Request(
        "http://localhost/api/records/private-id"
      );

      const res = await handler(req, undefined);

      expect(res.status).toBe(500);

      expect(await res.json()).toEqual({
        error: "Internal error",
        code: "INTERNAL",
      });

      const logs = JSON.stringify(spy.mock.calls);

      expect(logs).not.toContain("PRIVATE_TEST_MESSAGE");
      expect(logs).not.toContain("private-id");

    } finally {
      spy.mockRestore();
    }
  });

});
