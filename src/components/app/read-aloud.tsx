"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { speaker } from "@/lib/voice/tts";
import { useAssistant } from "@/lib/voice/store";
import { cn } from "@/lib/utils";

/**
 * Speaks `text` in the interface language (Sarvam voice, otherwise the device's own voice).
 * `auto` speaks once when the text appears — used only for the result of something the person just
 * did — and respects the "Spoken replies" setting.
 */
export function ReadAloud({ text, auto = false, className }: { text: string; auto?: boolean; className?: string }) {
  const { tr, uiLang } = useI18n();
  const [state, setState] = useState<"idle" | "speaking" | "silent">("idle");
  const run = useRef(0);
  const mine = useRef(false);

  const stop = useCallback(() => {
    run.current++;
    if (mine.current) speaker().cancel();
    mine.current = false;
    setState("idle");
  }, []);
  const speak = useCallback(async () => {
    const id = ++run.current;
    mine.current = true;
    setState("speaking");
    const ok = await speaker().speak(text, uiLang).then(() => speaker().lastEngine !== "none", () => false);
    if (id !== run.current) return;
    mine.current = false;
    setState(ok ? "idle" : "silent");
  }, [text, uiLang]);

  // New text or another language: stop the old speech.
  useEffect(() => stop, [text, uiLang, stop]);
  useEffect(() => {
    if (!auto || !useAssistant.getState().voiceOn) return;
    const t = setTimeout(() => void speak(), 0);
    return () => clearTimeout(t);
    // Only when the text itself changes, not when the language does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, text]);

  return (
    <span className={cn("inline-flex flex-col items-start gap-1", className)}>
      <button type="button" onClick={() => (state === "speaking" ? stop() : void speak())} data-testid="read-aloud"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 cursor-pointer">
        {state === "speaking" ? <><Square className="size-4 fill-current" aria-hidden />{tr("Stop reading")}<Loader2 className="size-4 animate-spin" aria-hidden /></> : <><Volume2 className="size-5" aria-hidden />{tr("Read aloud")}</>}
      </button>
      {state === "silent" && <span role="status" className="text-xs font-semibold text-warn">{tr("The voice is not available right now. Please read the text, or try again in a minute.")}</span>}
    </span>
  );
}
