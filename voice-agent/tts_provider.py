"""Piper voice factory and WAV helper for browser speech."""
import os
import io
import wave
from pathlib import Path
from functools import lru_cache
from threading import Lock
from importlib.util import find_spec

VOICES = {"en": "en_US-lessac-medium", "te": "te_IN-maya-medium", "hi": "hi_IN-pratham-medium"}
_tts_lock = Lock()


def tts_provider_name():
    return os.getenv("TTS_PROVIDER", "sarvam").strip().lower()


def piper_directory():
    return Path(os.getenv("PIPER_MODEL_DIR") or str(Path.home() / "Downloads" / "sushra-tts-models"))


def piper_voice(lang):
    voice = os.getenv(f"PIPER_VOICE_{lang.upper()}") or VOICES[lang]
    if not voice or Path(voice).name != voice or voice in (".", ".."):
        raise ValueError("Invalid Piper voice ID")
    return voice


def piper_model_path(lang):
    folder = piper_directory()
    voice = piper_voice(lang)
    model = folder / f"{voice}.onnx"
    config = folder / f"{voice}.onnx.json"
    if not model.is_file() or not config.is_file():
        raise RuntimeError(f"Local Piper files missing for {lang}")
    return model


def piper_files_ready():
    try:
        if find_spec("piper_tts") is None:
            return False
        for lang in VOICES:
            piper_model_path(lang)
        return True
    except (RuntimeError, OSError, ValueError):
        return False


def build_piper_tts(lang):
    from pipecat.services.piper.tts import PiperTTSService
    piper_model_path(lang)
    return PiperTTSService(
        download_dir=piper_directory(), force_redownload=False, use_cuda=False,
        settings=PiperTTSService.Settings(voice=piper_voice(lang)),
    )


@lru_cache(maxsize=3)
def _load_voice(model_path):
    from piper_tts import PiperVoice
    return PiperVoice.load(model_path, use_cuda=False)


def synthesize_wav(text, lang):
    model_path = piper_model_path(lang)
    with _tts_lock:
        voice = _load_voice(str(model_path))
        output = io.BytesIO()
        with wave.open(output, "wb") as wav_file:
            voice.synthesize_wav(text, wav_file)
        return output.getvalue()
