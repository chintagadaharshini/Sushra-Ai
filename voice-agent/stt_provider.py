"""Hybrid local STT for Pipecat 1.17.0; models must already be cached."""
import asyncio
import os
from pathlib import Path
from importlib.util import find_spec

import numpy as np
from pipecat.services.stt_service import SegmentedSTTService
from pipecat.services.settings import STTSettings
from pipecat.frames.frames import ErrorFrame, TranscriptionFrame
from pipecat.transcriptions.language import Language
from pipecat.utils.time import time_now_iso8601

LANGUAGES = {"en": Language.EN_IN, "te": Language.TE_IN, "hi": Language.HI_IN}
INDIC_MODELS = {
    "te": "csndhanasekar/sherpa-onnx-indicconformer-te-int8",
    "hi": "daxpatel235/sherpa-onnx-indicconformer-hi-ctc-int8",
}


def stt_provider_name():
    return os.getenv("STT_PROVIDER", "sarvam").strip().lower()


def local_stt_files_ready():
    """Cache presence only, not an inference health check."""
    try:
        from huggingface_hub import hf_hub_download
        if any(find_spec(name) is None for name in ("sherpa_onnx", "faster_whisper")):
            return False
        if os.getenv("WHISPER_MODEL", "small") != "small":
            return False  # only the benchmarked configuration is supported here
        models = [("Systran/faster-whisper-small", ["model.bin", "config.json", "tokenizer.json"])]
        models += [(repo, ["model.int8.onnx", "tokens.txt"]) for repo in INDIC_MODELS.values()]
        return all(
            Path(hf_hub_download(repo, filename, local_files_only=True)).is_file()
            for repo, filenames in models for filename in filenames
        )
    except Exception:
        return False


class LocalSTTService(SegmentedSTTService):
    def __init__(self, lang="en", **kwargs):
        if lang not in LANGUAGES:
            raise ValueError("Unsupported local STT language")
        super().__init__(settings=STTSettings(model="local-hybrid", language=LANGUAGES[lang]), **kwargs)
        self.lang = lang
        self.local_language = LANGUAGES[lang]
        self.threads = int(os.getenv("LOCAL_STT_THREADS", "6"))
        self.engine = None

    @property
    def wants_wav_segments(self):
        return False

    @property
    def segment_sample_rate(self):
        return 16000

    def load_model(self):
        if self.engine is not None:
            return
        if self.lang == "en":
            from faster_whisper import WhisperModel
            self.engine = WhisperModel(
                os.getenv("WHISPER_MODEL", "small"), device="cpu", compute_type="int8",
                cpu_threads=self.threads, local_files_only=True,
            )
        else:
            import sherpa_onnx
            from huggingface_hub import hf_hub_download
            repo = INDIC_MODELS[self.lang]
            self.engine = sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
                model=hf_hub_download(repo, "model.int8.onnx", local_files_only=True),
                tokens=hf_hub_download(repo, "tokens.txt", local_files_only=True),
                num_threads=self.threads,
            )

    async def prepare(self):
        await asyncio.to_thread(self.load_model)

    def decode_pcm(self, audio):
        if not audio or len(audio) % 2:
            return ""
        if self.engine is None:
            raise RuntimeError("Local STT model not loaded")
        samples = np.frombuffer(audio, dtype="<i2").astype(np.float32) / 32768.0
        if not np.any(samples):
            return ""
        if self.lang == "en":
            segments, _ = self.engine.transcribe(
                samples, language="en", task="transcribe", beam_size=1,
                temperature=0.0, vad_filter=False, condition_on_previous_text=False,
                max_new_tokens=128,
            )
            return " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.6).strip()
        stream = self.engine.create_stream()
        stream.accept_waveform(16000, samples)
        self.engine.decode_stream(stream)
        return stream.result.text.strip()

    async def run_stt(self, audio):
        try:
            await self.start_processing_metrics()
            try:
                text = await asyncio.to_thread(self.decode_pcm, audio)
            finally:
                await self.stop_processing_metrics()
            if text:
                yield TranscriptionFrame(text, self._user_id, time_now_iso8601(), self.local_language)
        except Exception as exc:
            import traceback
            from loguru import logger

            logger.error("Local STT failure: {}", type(exc).__name__)

            for frame in traceback.extract_tb(exc.__traceback__):
                logger.error(
                    "Location: {} | Line: {} | Function: {}",
                    frame.filename,
                    frame.lineno,
                    frame.name
                )

            yield ErrorFrame("Local speech recognition failed")
