"""Short-turn Saaras STT for the online Studio pipeline (Pipecat 1.17).
Audio stays in memory. REST contract: https://docs.sarvam.ai/api-reference/speech-to-text/transcribe
"""
from __future__ import annotations

import asyncio
import io
import json
import math
import unicodedata
import wave
from array import array
from collections.abc import AsyncGenerator
from typing import Any

import aiohttp
from loguru import logger
from pipecat.audio.speech_segment_buffer import SpeechSegmentBuffer
from pipecat.frames.frames import ErrorFrame, Frame, TranscriptionFrame
from pipecat.services.stt_service import SegmentedSTTService
from pipecat.services.settings import STTSettings
from pipecat.transcriptions.language import Language
from pipecat.utils.time import time_now_iso8601

LANGUAGE = {"en": Language.EN_IN, "hi": Language.HI_IN, "te": Language.TE_IN}
LANG_CODES = {"en": "en-IN", "hi": "hi-IN", "te": "te-IN"}
SAMPLE_RATE = 16000
MAX_SECONDS = 29  # including Pipecat's pre-roll and trailing silence
REQUEST_TIMEOUT = 6
RETRY_DELAY = 0.35
URL = "https://api.sarvam.ai/speech-to-text"
RETRYABLE = {408, 429, 500, 502, 503, 504}

# Static vocabulary only; never use a patient's record or medication list as hints.
COMMON_TERMS = [
    "Sushra", "health records", "blood test", "report", "hospital", "appointment",
    "profile", "care plan", "health trends", "prescription", "blood pressure",
    "blood sugar", "diabetes", "hypertension", "cholesterol", "thyroid",
    "haemoglobin", "glucose", "creatinine", "fever", "cough", "headache",
    "chest pain", "paracetamol", "metformin", "amlodipine", "milligram",
    "Hyderabad", "Visakhapatnam", "Vijayawada",
]
REGIONAL_TERMS = {
    "en": ["explain", "open", "show", "yes", "no", "ASHA", "patient"],
    "te": ["సుశ్రా", "ఆరోగ్య రికార్డులు", "రిపోర్ట్", "రక్త పరీక్ష", "వివరించు",
           "చూపించు", "తెరువు", "ఆసుపత్రి", "అపాయింట్‌మెంట్", "ప్రొఫైల్",
           "రక్తపోటు", "షుగర్", "జ్వరం", "దగ్గు", "తలనొప్పి", "అవును", "వద్దు",
           "హైదరాబాద్", "విశాఖపట్నం", "విజయవాడ"],
    "hi": ["सुश्रा", "स्वास्थ्य रिकॉर्ड", "रिपोर्ट", "ब्लड टेस्ट", "समझाओ",
           "दिखाओ", "खोलो", "अस्पताल", "अपॉइंटमेंट", "प्रोफ़ाइल", "रक्तचाप",
           "शुगर", "बुखार", "खांसी", "सिरदर्द", "हाँ", "नहीं", "हैदराबाद",
           "दिल्ली", "लखनऊ"],
}
RETRY_TEXT = {
    "en": "I couldn't understand that. Please speak clearly again, or type your command.",
    "te": "మీ మాట స్పష్టంగా వినిపించలేదు. మళ్లీ స్పష్టంగా మాట్లాడండి లేదా టైప్ చేయండి.",
    "hi": "आपकी बात स्पष्ट नहीं सुनाई दी। फिर से बोलें या टाइप करें।",
}
def keyterms(lang: str) -> list[str]:
    return list(dict.fromkeys(COMMON_TERMS + REGIONAL_TERMS[lang]))[:50]


class AudioRejected(ValueError):
    """A safe reason code, never an audio payload."""


class ProviderUnavailable(Exception):
    """Provider failure without raw response text."""


def prepare_wav(audio: bytes) -> bytes:
    """Validate the complete segment; remove low-frequency rumble, not speech."""
    try:
        with wave.open(io.BytesIO(audio), "rb") as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, SAMPLE_RATE):
                raise AudioRejected("invalid")
            n = wav.getnframes()
            if n > SAMPLE_RATE * MAX_SECONDS:
                raise AudioRejected("long")
            if n < SAMPLE_RATE // 5:
                raise AudioRejected("unclear")
            raw = wav.readframes(n)
            if len(raw) != n * 2:
                raise AudioRejected("invalid")
    except (wave.Error, EOFError) as exc:
        raise AudioRejected("invalid") from exc

    # One-pole 70 Hz high-pass, a conservative rumble/DC filter. No AGC or
    # hard speech gating; quiet/short words are left intact above the floor.
    samples = array("h")
    samples.frombytes(raw)
    import sys
    if sys.byteorder != "little":
        samples.byteswap()
    alpha = math.exp(-2 * math.pi * 70 / SAMPLE_RATE)
    prev = samples[0]
    filtered = 0.0
    energy = 0
    for i, sample in enumerate(samples):
        filtered = alpha * (filtered + sample - prev)
        prev = sample
        value = max(-32768, min(32767, round(filtered)))
        samples[i] = value
        energy += value * value
    if math.sqrt(energy / n) < 20:  # near-digital silence only (~ -64 dBFS)
        raise AudioRejected("unclear")
    if sys.byteorder != "little":
        samples.byteswap()
    result = io.BytesIO()
    with wave.open(result, "wb") as wav:
        wav.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
        wav.writeframes(samples.tobytes())
    return result.getvalue()


def validated_transcript(value: Any) -> str | None:
    """Reject empty, malformed or non-text output; never autocorrect medical words."""
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text or len(text) > 1000 or "\ufffd" in text:
        return None
    if any(unicodedata.category(c) == "Cc" and c not in "\r\n\t" for c in text):
        return None
    if not any(c.isalpha() for c in text) and text not in {"1", "2", "3", "4", "5"}:
        return None
    words = text.casefold().split()
    if text.casefold() in {"[noise]", "[music]", "[silence]", "[inaudible]", "(inaudible)"}:
        return None
    if len(words) >= 6 and len(set(words)) == 1:
        return None
    return text


def guard_tool_arguments(name: str, args: dict, messages: list) -> dict:
    """For diary proposals use the transcript, not model-generated words.
    Never interpret ambiguous speech as confirmation or selection.
    """
    if name not in {"log_health_entry", "reply_to_app_prompt"}:
        return args
    last = next((m for m in reversed(messages) if isinstance(m, dict) and m.get("role") == "user"), {})
    spoken = validated_transcript(last.get("content"))
    if not spoken:
        raise ValueError("Ask the user to repeat or type their request.")
    if name == "log_health_entry":
        if len(spoken) > 300:
            raise ValueError("Ask the user to report one short health entry at a time.")
        return {"user_words": spoken}
    exact = spoken.casefold().strip(" .,!?।")
    answers = {
        "yes": "yes", "no": "no", "అవును": "yes", "కాదు": "no", "వద్దు": "no",
        "हाँ": "yes", "हां": "yes", "नहीं": "no", "नही": "no",
        **{str(i): str(i) for i in range(1, 6)},
        **{word: str(i) for group in (
            ("one", "two", "three", "four", "five"),
            ("ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు"),
            ("एक", "दो", "तीन", "चार", "पाँच"),
        ) for i, word in enumerate(group, 1)},
    }
    answer = answers.get(exact)
    if not answer or answer != args.get("answer"):
        raise ValueError("Ask the user for an explicit yes, no, or option number.")
    return {"answer": answer}


async def request_transcript(session: aiohttp.ClientSession, audio: bytes, lang: str, model: str, api_key: str) -> Any:
    """Single bounded retry on transient errors. Never retry quota/auth failures."""
    for attempt in range(2):
        form = aiohttp.FormData()
        form.add_field("file", audio, filename="speech.wav", content_type="audio/wav")
        form.add_field("model", model)
        form.add_field("language_code", LANG_CODES[lang])
        form.add_field("mode", "transcribe" if lang == "en" else "codemix")
        if model == "saaras:v4":
            form.add_field("keyterms", json.dumps(keyterms(lang), ensure_ascii=False))
        delay = RETRY_DELAY
        try:
            async with session.post(URL, data=form, headers={"api-subscription-key": api_key},
                                    allow_redirects=False) as response:
                if response.status == 200:
                    try:
                        return await response.json()
                    except (ValueError, aiohttp.ContentTypeError):
                        raise ProviderUnavailable() from None
                logger.warning("Saaras STT HTTP {}", response.status)
                if response.status not in RETRYABLE:
                    raise ProviderUnavailable()
                # Respect a short numeric Retry-After; never block the live session
                # on an extended provider rate-limit window (or unknown date).
                retry_after = response.headers.get("Retry-After")
                if retry_after is not None:
                    try:
                        delay = max(delay, float(retry_after))
                    except ValueError:
                        raise ProviderUnavailable() from None
                    if not math.isfinite(delay) or delay > 1:
                        raise ProviderUnavailable()
        except (aiohttp.ClientError, asyncio.TimeoutError):
            logger.warning("Saaras STT connection or timeout failure")
        if attempt == 0:
            await asyncio.sleep(delay)
    raise ProviderUnavailable()


class SaarasTurnSTT(SegmentedSTTService):
    """Uses existing upstream Silero VAD; no new package or disk storage."""
    def __init__(self, *, api_key: str, lang: str, model: str = "saaras:v4"):
        if model not in ("saaras:v4", "saaras:v3"):
            raise ValueError("Unsupported Saaras model")
        # Wait budget for up to 2 x 6s requests, not a measured P99.
        super().__init__(sample_rate=SAMPLE_RATE, ttfs_p99_latency=14.0, stt_ttfb_timeout=14.0,
                         settings=STTSettings(model=model, language=LANGUAGE[lang]))
        # Pinned Pipecat 1.17 buffer. Cap at 30s; even a truncated buffer is
        # rejected by the 29s limit rather than sending a partial critical value.
        self._speech_buffer = SpeechSegmentBuffer(max_secs=30)
        self.lang, self.model, self._api_key = lang, model, api_key
        self._discard_through = 0

    async def run_stt(self, audio: bytes) -> AsyncGenerator[Frame, None]:
        if self._transcribing_segment < self._segment_count:
            # A new segment started before this one could be transcribed.
            # Reject the whole overlapping cluster rather than interpreting only
            # its tail, which might omit a negation or part of a measurement.
            self._discard_through = self._segment_count
            return
        if self._discard_through and self._transcribing_segment <= self._discard_through:
            yield ErrorFrame(error="SUSHRA_STT_UNCLEAR")
            return
        try:
            prepared = prepare_wav(audio)
        except AudioRejected as exc:
            yield ErrorFrame(error="SUSHRA_STT_LONG" if str(exc) == "long" else "SUSHRA_STT_UNCLEAR")
            return
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=REQUEST_TIMEOUT)) as session:
                payload = await request_transcript(session, prepared, self.lang, self.model, self._api_key)
            transcript = validated_transcript(payload.get("transcript") if isinstance(payload, dict) else None)
            if not transcript:
                yield ErrorFrame(error="SUSHRA_STT_UNCLEAR")
                return
            # Don't run an obsolete segment after a more recent speech turn.
            if self._transcribing_segment < self._segment_count:
                self._discard_through = self._segment_count
                return
            yield TranscriptionFrame(transcript, self._user_id, time_now_iso8601(), LANGUAGE[self.lang])
        except ProviderUnavailable:
            yield ErrorFrame(error="SUSHRA_STT_UNAVAILABLE")
