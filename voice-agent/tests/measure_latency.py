"""Real speech → action latency of the running Studio voice agent. Not a pytest test: run it directly.

    python tests/measure_latency.py            (from voice-agent/, with server.py running)

Speaks each command with Sarvam text-to-speech, streams it at normal speed like a microphone, and times from the
end of the spoken words to the action arriving for the browser to carry out. Uses Sarvam and Groq credits.
"""
import asyncio
import base64
import hashlib
import hmac
import io
import json
import os
import statistics
import sys
import time
import wave
from pathlib import Path

import aiohttp
import numpy as np
import pipecat.frames.protobufs.frames_pb2 as pb
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
AGENT = os.getenv("VOICE_AGENT_URL", "http://127.0.0.1:7860").rstrip("/")
SECRET = os.getenv("VOICE_AGENT_SHARED_SECRET", "")
RUNS = int(os.getenv("PERF_SPEECH_RUNS", "5"))
LIMIT = 4.0
SAY = {
    "en": "Show me my latest blood test report.",
    "hi": "मेरी नई ब्लड टेस्ट रिपोर्ट दिखाओ।",
    "te": "నా తాజా బ్లడ్ టెస్ట్ రిపోర్ట్ చూపించు.",
}
CHUNK = 640  # 20 ms of 16 kHz mono 16-bit audio


def token(lang: str) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"uid": "perf", "name": "Test", "role": "PATIENT", "lang": lang, "exp": int(time.time()) + 120}).encode()).decode().rstrip("=")
    sig = base64.urlsafe_b64encode(hmac.new(SECRET.encode(), payload.encode(), hashlib.sha256).digest()).decode().rstrip("=")
    return f"{payload}.{sig}"


def message(kind: str, data: dict) -> bytes:
    f = pb.Frame()
    f.message.data = json.dumps({"label": "rtvi-ai", "type": kind, "id": "perf", "data": data})
    return f.SerializeToString()


def audio(pcm: bytes) -> bytes:
    f = pb.Frame()
    f.audio.audio, f.audio.sample_rate, f.audio.num_channels = pcm, 16000, 1
    return f.SerializeToString()


async def speech(http: aiohttp.ClientSession, lang: str) -> bytes:
    async with http.post(f"{AGENT}/tts", json={"text": SAY[lang], "lang": lang}, headers={"x-sv-secret": SECRET}) as r:
        if r.status != 200:
            detail = (await r.json(content_type=None) or {}).get("detail", "")
            raise SystemExit(f"NOT MEASURED: the voice agent could not speak the test command (HTTP {r.status}: {detail}). HTTP 402 from Sarvam means the account has no credits.")
        clip = (await r.json())["audios"][0]
    with wave.open(io.BytesIO(base64.b64decode(clip))) as w:
        rate, pcm = w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), np.int16)
    n = int(len(pcm) * 16000 / rate)
    pcm = np.interp(np.arange(n) * rate / 16000, np.arange(len(pcm)), np.convolve(pcm, np.ones(3) / 3, "same")).astype(np.int16)
    loud = np.flatnonzero(np.abs(pcm) > 500)
    return pcm[: loud[-1] + 1].tobytes()  # cut trailing silence, so the clock starts when the words end


async def once(http: aiohttp.ClientSession, lang: str, pcm: bytes) -> tuple[float, str]:
    """Seconds from the last spoken sound to the action, and the action's name."""
    greeted, acted = asyncio.Event(), asyncio.Event()
    got: dict = {}
    async with http.ws_connect(f"{AGENT.replace('http', 'ws', 1)}/ws", params={"token": token(lang)}) as ws:
        async def listen() -> None:
            async for m in ws:
                if m.type != aiohttp.WSMsgType.BINARY:
                    continue
                f = pb.Frame.FromString(m.data)
                if f.WhichOneof("frame") != "message":
                    continue
                d = json.loads(f.message.data)
                if d.get("type") == "bot-stopped-speaking":
                    greeted.set()
                elif d.get("type") == "server-message" and "end" in got:
                    got["at"], got["action"] = time.perf_counter(), d["data"]
                    acted.set()

        async def microphone() -> None:
            await greeted.wait()
            data = bytes(16000) + pcm  # half a second of quiet, then the command
            start, sent = time.perf_counter(), 0
            while not acted.is_set():
                await ws.send_bytes(audio(data[sent * CHUNK : (sent + 1) * CHUNK].ljust(CHUNK, b"\0")))
                sent += 1
                if sent * CHUNK >= len(data) and "end" not in got:
                    got["end"] = time.perf_counter()
                await asyncio.sleep(max(0.0, start + sent * 0.02 - time.perf_counter()))

        listener = asyncio.create_task(listen())
        await ws.send_bytes(message("client-ready", {"version": "1.0.0", "about": {"library": "perf"}}))
        mic = asyncio.create_task(microphone())
        try:
            await asyncio.wait_for(acted.wait(), 45)
        finally:
            mic.cancel()
            await ws.close()
            listener.cancel()
    action = got["action"]
    return got["at"] - got["end"], str(action.get("action") or action.get("type") or action)[:60]


async def main() -> int:
    if not SECRET:
        print("VOICE_AGENT_SHARED_SECRET is missing in voice-agent/.env")
        return 1
    rows, failed = [], 0
    async with aiohttp.ClientSession() as http:
        for lang in SAY:
            clip, times = await speech(http, lang), []
            for i in range(RUNS):
                try:
                    seconds, action = await once(http, lang, clip)
                except (asyncio.TimeoutError, aiohttp.ClientError, KeyError) as e:
                    failed += 1
                    print(f"  {lang} run {i + 1}: no action ({type(e).__name__})", flush=True)
                    continue
                times.append(seconds)
                print(f"  {lang} run {i + 1}: {seconds:.2f} s → {action}", flush=True)
            if times:
                rows.append({"lang": lang, "runs": len(times), "median_s": round(statistics.median(times), 2), "max_s": round(max(times), 2), "times_s": [round(t, 2) for t in times]})
    slowest = max((r["max_s"] for r in rows), default=None)
    passed = failed == 0 and slowest is not None and slowest < LIMIT
    out = Path(__file__).resolve().parents[2] / "perf-results" / "speech.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "limit_s": LIMIT, "pass": passed, "no_action": failed, "rows": rows}, indent=2), encoding="utf8")
    for r in rows:
        print(f"Speech → action ({r['lang']}): median {r['median_s']} s, slowest {r['max_s']} s, {r['runs']} runs")
    print("PASS: every spoken command acted in under 4 seconds" if passed else f"FAIL: slowest {slowest} s, {failed} run(s) without an action")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
