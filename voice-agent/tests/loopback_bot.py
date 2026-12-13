
"""Integration-test bot (no Sarvam/Groq needed).

Tests browser tool execution through the RTVI transport
and writes results to SV_LOOPBACK_LOG.
"""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
import traceback

from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.workers.runner import WorkerRunner

from actions import ActionBridge, tool_to_action


SCRIPT = [
    ("go_to_page", {"page": "records"}),
    ("open_record", {"which": "latest"}),
    ("explain_record", {"language": "te"}),
    ("propose_form_change", {"field": "city", "value": "Guntur"}),
    ("reply_to_app_prompt", {"answer": "yes"}),
    ("propose_form_change", {"field": "aadhaar", "value": "1234"}),
]


async def run_bot(transport, request_data):

    worker = PipelineWorker(
        Pipeline([
            transport.input(),
            transport.output()
        ]),
        params=PipelineParams(
            audio_in_sample_rate=16000,
            audio_out_sample_rate=24000
        )
    )

    bridge = ActionBridge(
        send=worker.rtvi.send_server_message,
        timeout=15
    )

    log_path = os.getenv(
        "SV_LOOPBACK_LOG",
        os.path.join(
            tempfile.gettempdir(),
            "sv-loopback.json"
        )
    )

    results = {
        "request_data": request_data,
        "steps": []
    }

    @worker.rtvi.event_handler("on_client_message")
    async def on_msg(_r, msg):
        if msg.type == "sv-action-result":
            bridge.resolve(msg.data)

    @worker.rtvi.event_handler("on_client_ready")
    async def on_ready(_r):

        async def go():
            try:
                print("[Loopback] Test started", flush=True)

                for name, args in SCRIPT:

                    print(
                        f"[Loopback] Running: {name}",
                        flush=True
                    )

                    try:
                        action = tool_to_action(name, args)

                    except Exception as e:
                        results["steps"].append({
                            "tool": name,
                            "rejected": str(e)
                        })

                        print(
                            f"[Loopback] Rejected: {name}",
                            flush=True
                        )

                        continue

                    res = await bridge.request(action)

                    results["steps"].append({
                        "tool": name,
                        "result": res
                    })

                    print(
                        f"[Loopback] Completed: {name}",
                        flush=True
                    )

                    await asyncio.sleep(0.3)

                # Create destination directory if required
                os.makedirs(
                    os.path.dirname(os.path.abspath(log_path)),
                    exist_ok=True
                )

                # Write JSON to a temporary file first
                temp_path = log_path + ".tmp"

                with open(
                    temp_path,
                    "w",
                    encoding="utf-8"
                ) as f:

                    json.dump(
                        results,
                        f,
                        ensure_ascii=False,
                        indent=2
                    )

                    f.flush()

                # Publish the complete JSON file atomically
                os.replace(temp_path, log_path)

                print(
                    "[Loopback] JSON log saved successfully",
                    flush=True
                )

                print(
                    f"[Loopback] Log location: {log_path}",
                    flush=True
                )

            except Exception:
                print(
                    "[Loopback] Execution failed",
                    flush=True
                )

                traceback.print_exc()
                raise

        asyncio.create_task(go())

    runner = WorkerRunner(handle_sigint=False)

    await runner.add_workers(worker)

    @transport.event_handler("on_client_disconnected")
    async def on_dc(_t, _c):
        await runner.cancel()

    await runner.run()
