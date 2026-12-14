"""Manual smoke test for synthetic recordings and local WAV generation; no database writes."""
import asyncio
import io
import os
import time
import wave
from pathlib import Path

os.environ["LLM_PROVIDER"] = "ollama"
os.environ["STT_PROVIDER"] = "local"
os.environ["TTS_PROVIDER"] = "piper"
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ.pop("SV_LOOPBACK_TEST", None)

import av
from stt_provider import LocalSTTService
from tts_provider import build_piper_tts, synthesize_wav
from server import _readiness

SAMPLES = Path(__file__).resolve().parent.parent / "speech-test"
TESTS = [
    ("en", "english.m4a", "Open my health records."),
    ("te", "telugu.m4a", "నా ఆరోగ్య రికార్డులను తెరవండి"),
    ("hi", "hindi.m4a", "मेरे स्वास्थ्य रिकॉर्ड खोलिए।"),
]


def read_pcm(path):
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks = []
    with av.open(str(path)) as container:
        for frame in container.decode(audio=0):
            for out in resampler.resample(frame):
                chunks.append(out.to_ndarray().astype("<i2", copy=False).tobytes())
        for out in resampler.resample(None):
            chunks.append(out.to_ndarray().astype("<i2", copy=False).tobytes())
    return b"".join(chunks)


async def main():
    checks = await _readiness()
    print("Readiness:", checks)
    if not all(checks.values()):
        raise SystemExit("Provider readiness failed; see checks above.")
    for lang, filename, expected in TESTS:
        stt = LocalSTTService(lang=lang)
        await stt.prepare()
        pcm = read_pcm(SAMPLES / filename)
        start = time.perf_counter()
        text = await asyncio.to_thread(stt.decode_pcm, pcm)
        print(f"{lang} STT: {text!r} ({time.perf_counter() - start:.2f}s)")
        if not text:
            raise RuntimeError(f"No speech recognized for {lang}")
        print("Reference:", expected)
        assert stt.decode_pcm(b"\x00\x00" * 16000) == ""
        del stt
        tts = build_piper_tts(lang)
        print(f"{lang} Pipecat TTS initialized")
        del tts
        audio = await asyncio.to_thread(synthesize_wav, expected, lang)
        with wave.open(io.BytesIO(audio), "rb") as wav:
            assert wav.getnframes() > 0
            print(f"{lang} WAV: {wav.getframerate()} Hz, {wav.getnframes()/wav.getframerate():.2f}s")
    print("Smoke checks finished. Manually compare transcriptions; not an accuracy or end-to-end pass.")


if __name__ == "__main__":
    asyncio.run(main())
