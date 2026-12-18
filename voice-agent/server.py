"""FastAPI voice agent: authenticated WebSocket/WebRTC, provider readiness and browser TTS."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import time

from dotenv import load_dotenv
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Request, WebSocket
from loguru import logger
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.request_handler import (
    IceCandidate, SmallWebRTCPatchRequest, SmallWebRTCRequest, SmallWebRTCRequestHandler,
)
from transports import webrtc_transport, websocket_transport
from llm_provider import provider_name, ollama_model
from stt_provider import stt_provider_name, local_stt_files_ready
from tts_provider import tts_provider_name, piper_files_ready, synthesize_wav

load_dotenv(override=False)
app = FastAPI(title="Sushra AI voice agent", docs_url=None, redoc_url=None)
handler = SmallWebRTCRequestHandler()
LOOPBACK = os.getenv("SV_LOOPBACK_TEST") in ("1", "audio")


def _secret() -> str:
    return os.getenv("VOICE_AGENT_SHARED_SECRET", "")


def _authorize(secret: str | None) -> None:
    expected = _secret()
    if not expected or not secret or not hmac.compare_digest(secret, expected):
        raise HTTPException(status_code=401, detail="unauthorized")


def _b64d(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def verify_session_token(token: str | None, now: float | None = None) -> dict | None:
    """Verify the existing Next.js HMAC session token."""
    secret = _secret()
    if not secret or not token or token.count(".") != 1:
        return None
    payload_b64, sig_b64 = token.split(".")
    expected = hmac.new(secret.encode(), payload_b64.encode(), hashlib.sha256).digest()
    try:
        if not hmac.compare_digest(expected, _b64d(sig_b64)):
            return None
        payload = json.loads(_b64d(payload_b64))
    except (ValueError, json.JSONDecodeError):
        return None
    if not isinstance(payload, dict) or float(payload.get("exp", 0)) < (now or time.time()):
        return None
    return payload


def _configured() -> dict[str, bool]:
    if LOOPBACK:
        return {"sarvam": True, "groq": True}
    checks = {}
    stt, tts, llm = stt_provider_name(), tts_provider_name(), provider_name()
    if stt == "sarvam" or tts == "sarvam":
        checks["sarvam"] = bool(os.getenv("SARVAM_API_KEY"))
    if stt == "local":
        checks["local_stt"] = local_stt_files_ready()
    elif stt != "sarvam":
        checks["stt"] = False
    if tts == "piper":
        checks["piper"] = piper_files_ready()
    elif tts != "sarvam":
        checks["tts"] = False
    if llm == "groq":
        checks["groq"] = bool(os.getenv("GROQ_API_KEY"))
    elif llm == "ollama":
        checks["ollama"] = bool(ollama_model())
    else:
        checks["llm"] = False
    return checks


async def _readiness() -> dict[str, bool]:
    checks = await asyncio.to_thread(_configured)
    if LOOPBACK:
        return checks
    if "ollama" in checks:
        import aiohttp
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=2)) as session:
                async with session.get("http://127.0.0.1:11434/api/tags") as response:
                    response.raise_for_status()
                    data = await response.json()
                    names = {model.get("name") for model in data.get("models", [])}
                    checks["ollama"] = ollama_model() in names
        except Exception:
            checks["ollama"] = False
    return checks


@app.on_event("startup")
async def _warm_up() -> None:
    if not LOOPBACK:
        import bot  # noqa: F401
    checks = await _readiness()
    logger.info(f"Voice agent ready (providers configured: {checks}, secret set: {bool(_secret())})")


@app.get("/healthz")
async def healthz():
    return {"ok": True}


@app.get("/health")
async def health(x_sv_secret: str | None = Header(default=None)):
    _authorize(x_sv_secret)
    keys = await _readiness()
    return {"ok": all(keys.values()), "keys": keys, "transports": ["websocket", "webrtc"]}


TTS_LANG = {"en": "en-IN", "hi": "hi-IN", "te": "te-IN"}


def _chunks(text: str, limit: int = 450) -> list[str]:
    """Original Sarvam chunking contract, with the Hindi danda preserved."""
    import re
    parts, cur = [], ""
    for sentence in re.split(r"(?<=[.!?।])\s+", text.strip()):
        if len(cur) + len(sentence) + 1 > limit and cur:
            parts.append(cur.strip())
            cur = ""
        cur += sentence + " "
    if cur.strip():
        parts.append(cur.strip())
    return [p[:limit] for p in parts][:8]


@app.post("/tts")
async def tts(request: Request, x_sv_secret: str | None = Header(default=None)):
    """Browser voice synthesis; preserve the existing base64 WAV response."""
    _authorize(x_sv_secret)
    try:
        body = await request.json()
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid JSON") from e
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    text = str(body.get("text", ""))[:3000]
    lang_code = body.get("lang", "en")
    if lang_code not in ("en", "te", "hi"):
        lang_code = "en"
    if not text.strip():
        raise HTTPException(status_code=400, detail="empty text")

    provider = tts_provider_name()
    if provider == "piper":
        try:
            audio = await asyncio.to_thread(synthesize_wav, text, lang_code)
            return {"mime": "audio/wav", "audios": [base64.b64encode(audio).decode("ascii")]}
        except Exception as e:
            logger.warning("Local TTS unavailable")
            raise HTTPException(status_code=503, detail="Local TTS unavailable") from e
    if provider != "sarvam":
        raise HTTPException(status_code=503, detail="Unsupported TTS provider")
    if not os.getenv("SARVAM_API_KEY"):
        raise HTTPException(status_code=503, detail="SARVAM_API_KEY is not set")
    lang = TTS_LANG[lang_code]
    import aiohttp

    audios: list[str] = []
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as session:
        for chunk in _chunks(text):
            payload = {
                "text": chunk, "target_language_code": lang,
                "speaker": os.getenv("TTS_VOICE", "priya"), "speech_sample_rate": 24000,
                "enable_preprocessing": True, "model": os.getenv("TTS_MODEL", "bulbul:v3"), "pace": 0.95,
            }
            try:
                async with session.post(
                    "https://api.sarvam.ai/text-to-speech", json=payload,
                    headers={"api-subscription-key": os.environ["SARVAM_API_KEY"], "Content-Type": "application/json"},
                ) as r:
                    if r.status != 200:
                        logger.warning(f"Sarvam TTS HTTP {r.status}")
                        raise HTTPException(status_code=502, detail=f"Sarvam TTS returned HTTP {r.status}")
                    data = await r.json()
                    audios.extend(data.get("audios") or [])
            except (aiohttp.ClientError, asyncio.TimeoutError) as e:
                logger.warning("Sarvam TTS unreachable")
                raise HTTPException(status_code=502, detail="Sarvam TTS unreachable") from e
    if not audios:
        raise HTTPException(status_code=502, detail="Sarvam TTS returned no audio")
    return {"mime": "audio/wav", "audios": audios}


def _bot_module():
    if os.getenv("SV_LOOPBACK_TEST") == "audio":
        from tests import loopback_audio_bot as m
    elif LOOPBACK:
        from tests import loopback_bot as m
    else:
        import bot as m
    return m


@app.websocket("/ws")
async def ws(websocket: WebSocket):
    session = verify_session_token(websocket.query_params.get("token"))
    if session is None:
        await websocket.close(code=4401, reason="unauthorized")
        return
    if not all((await _readiness()).values()):
        await websocket.close(code=4503, reason="Voice provider is not ready")
        return
    await websocket.accept()
    request_data = {"lang": session.get("lang"), "firstName": session.get("name"), "role": session.get("role")}
    m = _bot_module()
    try:
        await m.run_bot(websocket_transport(websocket), request_data)
    except Exception as exc:
        import traceback
        logger.error("Voice session failed: {}", type(exc).__name__)
        for frame in traceback.extract_tb(exc.__traceback__):
            logger.error(
                "Location: {} | Line: {} | Function: {}",
                frame.filename, frame.lineno, frame.name
            )


@app.post("/api/offer")
async def offer(request: Request, background_tasks: BackgroundTasks, x_sv_secret: str | None = Header(default=None)):
    _authorize(x_sv_secret)
    if not all((await _readiness()).values()):
        raise HTTPException(status_code=503, detail="Voice provider is not ready")
    body = await request.json()
    req = SmallWebRTCRequest.from_dict(body)
    request_data = req.request_data if isinstance(req.request_data, dict) else {}

    async def on_connection(connection: SmallWebRTCConnection):
        m = _bot_module()
        background_tasks.add_task(m.run_bot, webrtc_transport(connection), request_data)

    return await handler.handle_web_request(request=req, webrtc_connection_callback=on_connection)


@app.patch("/api/offer")
async def ice(request: Request, x_sv_secret: str | None = Header(default=None)):
    _authorize(x_sv_secret)
    body = await request.json()
    patch = SmallWebRTCPatchRequest(
        pc_id=body["pc_id"] if "pc_id" in body else body["pcId"],
        candidates=[
            IceCandidate(candidate=c["candidate"], sdp_mid=c.get("sdp_mid", c.get("sdpMid")), sdp_mline_index=c.get("sdp_mline_index", c.get("sdpMLineIndex")))
            for c in body.get("candidates", [])
        ],
    )
    await handler.handle_patch_request(patch)
    return {"status": "success"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=os.getenv("HOST", "0.0.0.0"), port=int(os.getenv("PORT", "7860")))
