
import { z } from "zod";
import { withAuth, readRequestJson } from "@/server/http";
import { enforce } from "@/server/rate-limit";
import { forwardToAgent } from "@/server/voice-agent";
import { LANGS } from "@/lib/domain";

const schema = z
  .object({
    text: z.string().min(1).max(3000),
    lang: z.enum(LANGS),
  })
  .strict();

export const POST = withAuth(async (req, user) => {
  enforce("tts", user.id);

  const body = schema.parse(await readRequestJson(req));

  return forwardToAgent("/tts", {
    method: "POST",
    body: JSON.stringify(body),
    timeoutMs: 75000,
  });
});
