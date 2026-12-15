import inspect
from unittest.mock import AsyncMock, Mock

import pytest

from stt_provider import LocalSTTService, LANGUAGES
from pipecat.frames.frames import (
    TranscriptionFrame,
    ErrorFrame,
)


def make_service(lang):
    stt = LocalSTTService(lang=lang)
    stt.start_processing_metrics = AsyncMock()
    stt.stop_processing_metrics = AsyncMock()
    stt._user_id = "synthetic-test"
    return stt


@pytest.mark.parametrize("lang", ["en", "te", "hi"])
@pytest.mark.asyncio
async def test_local_stt_transcription(lang):
    assert not inspect.isabstract(LocalSTTService)

    stt = make_service(lang)
    stt.decode_pcm = Mock(return_value="Synthetic test")

    frames = [
        frame
        async for frame in stt.run_stt(b"\x01\x00")
    ]

    assert len(frames) == 1
    assert isinstance(frames[0], TranscriptionFrame)
    assert frames[0].text == "Synthetic test"
    assert frames[0].language == LANGUAGES[lang]

    stt.start_processing_metrics.assert_awaited_once()
    stt.stop_processing_metrics.assert_awaited_once()


@pytest.mark.asyncio
async def test_local_stt_empty_transcription():
    stt = make_service("en")
    stt.decode_pcm = Mock(return_value="")

    frames = [
        frame
        async for frame in stt.run_stt(b"\x00\x00")
    ]

    assert frames == []
    stt.stop_processing_metrics.assert_awaited_once()


@pytest.mark.asyncio
async def test_local_stt_decode_failure():
    stt = make_service("en")
    stt.decode_pcm = Mock(
        side_effect=RuntimeError("Synthetic failure")
    )

    frames = [
        frame
        async for frame in stt.run_stt(b"\x01\x00")
    ]

    assert len(frames) == 1
    assert isinstance(frames[0], ErrorFrame)

    stt.stop_processing_metrics.assert_awaited_once()
