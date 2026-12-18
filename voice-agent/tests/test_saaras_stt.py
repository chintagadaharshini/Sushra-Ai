"""Offline regression tests; synthetic PCM and mocked provider, no paid API calls."""
import asyncio
import io
import json
import math
import struct
import wave
from unittest.mock import AsyncMock

import aiohttp
import pytest
from pipecat.frames.frames import ErrorFrame, TranscriptionFrame

import saaras_stt as stt

def wav_bytes(seconds=0.5, amplitude=1000, freq=350, rumble=0):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setparams((1, 2, stt.SAMPLE_RATE, 0, "NONE", "not compressed"))
        pcm = [int(amplitude * math.sin(2*math.pi*freq*i/stt.SAMPLE_RATE)
                   + rumble * math.sin(2*math.pi*15*i/stt.SAMPLE_RATE))
               for i in range(int(seconds*stt.SAMPLE_RATE))]
        wav.writeframes(struct.pack("<" + "h"*len(pcm), *pcm))
    return buf.getvalue()


@pytest.mark.parametrize("lang, transcript", [
    ("en", "Open my health records"),
    ("te", "నా ఆరోగ్య రికార్డులు తెరవండి"),
    ("hi", "मेरे स्वास्थ्य रिकॉर्ड खोलिए"),
    ("te", "నా blood pressure 120 over 80"),
    ("hi", "मुझे headache और fever है"),
    ("en", "I take metformin"),
])
@pytest.mark.asyncio
async def test_multilingual_frames(monkeypatch, lang, transcript):
    request = AsyncMock(return_value={"transcript": transcript})
    monkeypatch.setattr(stt, "request_transcript", request)
    service = stt.SaarasTurnSTT(api_key="test-key", lang=lang)
    frames = [f async for f in service.run_stt(wav_bytes(rumble=300))]
    assert len(frames) == 1 and isinstance(frames[0], TranscriptionFrame)
    assert frames[0].text == transcript
    assert frames[0].language == stt.LANGUAGE[lang]
    assert request.await_args.args[2:4] == (lang, "saaras:v4")


@pytest.mark.parametrize("audio, code", [
    (wav_bytes(amplitude=0), "SUSHRA_STT_UNCLEAR"),
    (wav_bytes(seconds=0.05), "SUSHRA_STT_UNCLEAR"),
    (b"invalid", "SUSHRA_STT_UNCLEAR"),
    (wav_bytes(seconds=30), "SUSHRA_STT_LONG"),
])
@pytest.mark.asyncio
async def test_unusable_audio_no_upload(monkeypatch, audio, code):
    request = AsyncMock()
    monkeypatch.setattr(stt, "request_transcript", request)
    service = stt.SaarasTurnSTT(api_key="test-key", lang="en")
    frames = [f async for f in service.run_stt(audio)]
    assert len(frames) == 1 and isinstance(frames[0], ErrorFrame)
    assert frames[0].error == code
    request.assert_not_awaited()


def rms(audio):
    with wave.open(io.BytesIO(audio), "rb") as wav:
        n = wav.getnframes()
        samples = struct.unpack("<" + "h"*n, wav.readframes(n))
    return math.sqrt(sum(x*x for x in samples)/n)


def test_low_frequency_filter():
    source = wav_bytes(amplitude=1000, freq=15)
    cleaned = stt.prepare_wav(source)
    assert rms(cleaned) < rms(source) * 0.35
    # Speech-band test tone is not severely attenuated.
    source = wav_bytes(freq=350)
    assert rms(stt.prepare_wav(source)) > rms(source) * 0.90


@pytest.mark.parametrize("value", ["", "  ", "[noise]", "???", "\ufffd", "word "*6, None])
def test_unusable_transcript(value):
    assert stt.validated_transcript(value) is None


@pytest.mark.parametrize("lang", ["en", "te", "hi"])
def test_keyterms_contract(lang):
    terms = stt.keyterms(lang)
    assert 0 < len(terms) <= 50 and len(set(terms)) == len(terms)
    assert all(0 < len(term) <= 64 for term in terms)
    assert {"metformin", "fever", "diabetes", "blood pressure"} <= set(terms)


class Reply:
    def __init__(self, status, payload=None, headers=None):
        self.status, self.payload, self.headers = status, payload, headers or {}

    async def __aenter__(self):
        if isinstance(self.status, Exception):
            raise self.status
        return self

    async def __aexit__(self, *args):
        return False

    async def json(self):
        if isinstance(self.payload, Exception):
            raise self.payload
        return self.payload


class Session:
    def __init__(self, replies):
        self.replies, self.requests = iter(replies), []

    def post(self, url, **kwargs):
        self.requests.append((url, kwargs))
        return next(self.replies)


@pytest.mark.asyncio
async def test_documented_multipart_codemix_and_retry(monkeypatch):
    monkeypatch.setattr(stt, "RETRY_DELAY", 0)
    session = Session([Reply(503), Reply(200, {"transcript": "నా blood pressure"})])
    result = await stt.request_transcript(session, wav_bytes(), "te", "saaras:v4", "synthetic-key")
    assert result["transcript"] == "నా blood pressure"
    assert len(session.requests) == 2
    for url, req in session.requests:
        assert url == stt.URL and req["allow_redirects"] is False
        assert req["headers"] == {"api-subscription-key": "synthetic-key"}
        fields = {field[0]["name"]: field[2] for field in req["data"]._fields}
        assert fields["language_code"] == "te-IN"
        assert fields["mode"] == "codemix"
        assert fields["model"] == "saaras:v4"
        assert json.loads(fields["keyterms"]) == stt.keyterms("te")
        assert isinstance(fields["file"], bytes)


@pytest.mark.parametrize("status", [400, 401, 402, 403, 422])
@pytest.mark.asyncio
async def test_no_retry_on_permanent_error(status):
    session = Session([Reply(status, {"secret": "never report this"})])
    with pytest.raises(stt.ProviderUnavailable):
        await stt.request_transcript(session, wav_bytes(), "en", "saaras:v4", "key")
    assert len(session.requests) == 1


@pytest.mark.parametrize("error", [asyncio.TimeoutError(), aiohttp.ClientConnectionError("private detail"), 503])
@pytest.mark.asyncio
async def test_transient_failure_bounded(monkeypatch, error):
    monkeypatch.setattr(stt, "RETRY_DELAY", 0)
    session = Session([Reply(error), Reply(error)])
    with pytest.raises(stt.ProviderUnavailable):
        await stt.request_transcript(session, wav_bytes(), "en", "saaras:v4", "key")
    assert len(session.requests) == 2


@pytest.mark.asyncio
async def test_long_retry_after_not_retried():
    session = Session([Reply(429, headers={"Retry-After": "60"})])
    with pytest.raises(stt.ProviderUnavailable):
        await stt.request_transcript(session, wav_bytes(), "en", "saaras:v4", "key")
    assert len(session.requests) == 1


@pytest.mark.asyncio
async def test_provider_failure_safe_frame(monkeypatch):
    monkeypatch.setattr(stt, "request_transcript", AsyncMock(side_effect=stt.ProviderUnavailable("private")))
    service = stt.SaarasTurnSTT(api_key="secret", lang="en")
    frames = [f async for f in service.run_stt(wav_bytes())]
    assert len(frames) == 1 and frames[0].error == "SUSHRA_STT_UNAVAILABLE"
    assert frames[0].exception is None


def test_medical_tool_cannot_invent_numbers():
    args = stt.guard_tool_arguments("log_health_entry", {"user_words": "BP 180/100"}, [
        {"role": "user", "content": "నా BP 120/80"},
        {"role": "assistant", "content": "Okay"},
    ])
    assert args == {"user_words": "నా BP 120/80"}


@pytest.mark.parametrize("spoken, answer", [("yes", "yes"), ("అవును", "yes"), ("हाँ", "yes"), ("వద్దు", "no"), ("2", "2")])
def test_literal_confirmation(spoken, answer):
    assert stt.guard_tool_arguments("reply_to_app_prompt", {"answer": answer}, [{"role":"user","content":spoken}]) == {"answer":answer}


@pytest.mark.parametrize("spoken, answer", [("maybe yes", "yes"), ("no", "yes"), ("yes I think", "yes"), ("I have fever", "yes")])
def test_reject_ambiguous_confirmation(spoken, answer):
    with pytest.raises(ValueError):
        stt.guard_tool_arguments("reply_to_app_prompt", {"answer": answer}, [{"role":"user","content":spoken}])


@pytest.mark.asyncio
async def test_superseded_segment_never_uploaded(monkeypatch):
    request = AsyncMock()
    monkeypatch.setattr(stt, "request_transcript", request)
    service = stt.SaarasTurnSTT(api_key="key", lang="en")
    service._segment_count = 2
    service._transcribing_segment = 1
    assert [f async for f in service.run_stt(wav_bytes())] == []
    request.assert_not_awaited()

@pytest.mark.asyncio
async def test_overlap_rejects_tail_instead_of_partial_medical_input(monkeypatch):
    request = AsyncMock()
    monkeypatch.setattr(stt, "request_transcript", request)
    service = stt.SaarasTurnSTT(api_key="key", lang="en")
    service._segment_count = 2
    service._transcribing_segment = 1
    assert [f async for f in service.run_stt(wav_bytes())] == []
    service._transcribing_segment = 2
    frames = [f async for f in service.run_stt(wav_bytes())]
    assert len(frames) == 1 and frames[0].error == "SUSHRA_STT_UNCLEAR"
    request.assert_not_awaited()


def test_audio_buffer_is_bounded_but_not_uploaded_as_truncated_speech():
    service = stt.SaarasTurnSTT(api_key="key", lang="en")
    buffer = service._speech_buffer
    buffer.set_sample_rate(stt.SAMPLE_RATE)
    buffer.start()
    buffer.append(bytes(stt.SAMPLE_RATE * 2 * 40))
    assert len(buffer.stop()) == stt.SAMPLE_RATE * 2 * 30


@pytest.mark.asyncio
async def test_legacy_model_omits_unsupported_keyterms():
    session = Session([Reply(200, {"transcript": "open records"})])
    await stt.request_transcript(session, wav_bytes(), "en", "saaras:v3", "key")
    fields = {field[0]["name"]: field[2] for field in session.requests[0][1]["data"]._fields}
    assert fields["language_code"] == "en-IN"
    assert fields["mode"] == "transcribe"
    assert "keyterms" not in fields

@pytest.mark.asyncio
async def test_real_pipecat_segment_pipeline(monkeypatch):
    """Exercise the pinned Pipecat lifecycle and VAD-to-WAV framing, no cloud."""
    from pipecat.frames.frames import (EndFrame, InputAudioRawFrame,
        VADUserStartedSpeakingFrame, VADUserStoppedSpeakingFrame)
    from pipecat.pipeline.pipeline import Pipeline
    from pipecat.pipeline.worker import PipelineParams, PipelineWorker
    from pipecat.processors.frame_processor import FrameProcessor
    from pipecat.workers.runner import WorkerRunner

    request = AsyncMock(return_value={"transcript": "Open my records"})
    monkeypatch.setattr(stt, "request_transcript", request)
    service = stt.SaarasTurnSTT(api_key="key", lang="en")
    seen = asyncio.Event()

    class Collector(FrameProcessor):
        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            if isinstance(frame, TranscriptionFrame):
                assert frame.text == "Open my records"
                assert frame.finalized
                seen.set()
            await self.push_frame(frame, direction)

    worker = PipelineWorker(Pipeline([service, Collector()]), params=PipelineParams(
        enable_metrics=False, audio_in_sample_rate=16000, audio_out_sample_rate=24000))
    runner = WorkerRunner(handle_sigint=False)
    await runner.add_workers(worker)

    async def feed():
        await asyncio.sleep(0.1)
        await worker.queue_frame(VADUserStartedSpeakingFrame())
        await asyncio.sleep(0.05)
        with wave.open(io.BytesIO(wav_bytes()), "rb") as wav:
            pcm = wav.readframes(wav.getnframes())
        await worker.queue_frame(InputAudioRawFrame(audio=pcm, sample_rate=16000, num_channels=1))
        await asyncio.sleep(0.05)
        await worker.queue_frame(VADUserStoppedSpeakingFrame())
        await asyncio.wait_for(seen.wait(), 3)
        await worker.queue_frame(EndFrame())

    task = asyncio.create_task(feed())
    try:
        await asyncio.wait_for(runner.run(), 6)
        await task
        request.assert_awaited_once()
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
