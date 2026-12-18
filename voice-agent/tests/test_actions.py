import asyncio
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from actions import TOOL_SPECS, ActionBridge, ActionError, tool_to_action  # noqa: E402


def intent(name, **args):
    return tool_to_action(name, args)["intent"]


def test_navigation_maps_to_intents():
    assert intent("go_to_page", page="records") == {"type": "OPEN_HEALTH_RECORDS", "params": {}}
    assert intent("go_to_page", page="help")["params"] == {"openHelpPage": True}
    with pytest.raises(ActionError):
        tool_to_action("go_to_page", {"page": "admin"})


def test_open_and_explain_records():
    assert intent("open_record", category="blood_test", which="latest") == {
        "type": "OPEN_SPECIFIC_REPORT", "params": {"ordinal": "latest", "category": "blood_test"}}
    assert intent("open_record", which="2")["params"] == {"ordinal": 2}
    assert intent("explain_record", language="te") == {"type": "EXPLAIN_REPORT", "params": {"targetLang": "te", "anaphora": True}}
    with pytest.raises(ActionError):
        tool_to_action("explain_record", {"language": "fr"})
    with pytest.raises(ActionError):
        tool_to_action("open_record", {})


def test_form_changes_are_whitelisted():
    assert intent("propose_form_change", field="city", value="Hyderabad")["params"] == {"field": "city", "value": "Hyderabad"}
    assert intent("propose_form_change", field="voiceResponses", value="off")["params"]["value"] is False
    for bad in ({"field": "aadhaar", "value": "1234"}, {"field": "city", "value": "Atlantis"}, {"field": "preferredLanguage", "value": "fr"}):
        with pytest.raises(ActionError):
            tool_to_action("propose_form_change", bad)


def test_prompt_replies_and_facilities():
    assert tool_to_action("reply_to_app_prompt", {"answer": "yes"}) == {"kind": "reply", "text": "yes"}
    with pytest.raises(ActionError):
        tool_to_action("reply_to_app_prompt", {"answer": "delete everything"})
    assert intent("search_facilities", city="Visakhapatnam", facility_type="HOSPITAL")["params"] == {"city": "Visakhapatnam", "facilityType": "HOSPITAL"}


def test_every_tool_spec_is_handled():
    for spec in TOOL_SPECS:
        args = {k: (v.get("enum") or ["x"])[0] for k, v in spec["properties"].items() if k in spec["required"]}
        if spec["name"] == "open_record":
            args = {"which": "latest"}
        if spec["name"] == "propose_form_change":
            args = {"field": "textScale", "value": "large"}
        if spec["name"] == "select_patient":
            args = {"number": 1}
        assert tool_to_action(spec["name"], args)["kind"] in ("intent", "reply", "diary", "visit", "reminder")


def test_bridge_round_trip_and_timeout():
    async def run():
        sent = []

        async def send(msg):
            sent.append(msg)

        bridge = ActionBridge(send, timeout=0.5)
        task = asyncio.create_task(bridge.request({"kind": "reply", "text": "yes"}))
        await asyncio.sleep(0.01)
        assert sent[0]["type"] == "sv-action"
        assert bridge.resolve({"id": sent[0]["id"], "result": {"ok": True, "say": "done"}})
        assert (await task) == {"ok": True, "say": "done"}
        assert not bridge.resolve({"id": "unknown", "result": {}})
        timed_out = await bridge.request({"kind": "reply", "text": "no"})
        assert timed_out["ok"] is False

    asyncio.run(run())


def test_log_health_entry_passes_only_the_users_words():
    a = tool_to_action("log_health_entry", {"user_words": "  my bp is 130 over 85  "})
    assert a == {"kind": "diary", "text": "my bp is 130 over 85"}
    assert len(tool_to_action("log_health_entry", {"user_words": "x" * 500})["text"]) == 300


def test_log_health_entry_requires_words():
    import pytest

    with pytest.raises(ActionError):
        tool_to_action("log_health_entry", {})


def test_timeline_and_trends_pages():
    assert tool_to_action("go_to_page", {"page": "timeline"})["intent"]["type"] == "OPEN_TIMELINE"
    assert tool_to_action("go_to_page", {"page": "trends"})["intent"]["type"] == "OPEN_TRENDS"


def test_health_worker_tools_are_registered():
    names = {spec["name"] for spec in TOOL_SPECS}
    assert {"add_visit", "set_reminder", "select_patient"} <= names


def test_add_visit_passes_only_the_users_words():
    a = tool_to_action("add_visit", {"user_words": "  add visit BP 130 over 85 weight 60 kg sugar 140 notes mild cough "})
    assert a == {"kind": "visit", "text": "add visit BP 130 over 85 weight 60 kg sugar 140 notes mild cough"}
    assert len(tool_to_action("add_visit", {"user_words": "x" * 500})["text"]) == 300
    for bad in ({}, {"user_words": ""}, {"user_words": "   "}):
        with pytest.raises(ActionError):
            tool_to_action("add_visit", bad)


def test_set_reminder_passes_only_the_users_words():
    a = tool_to_action("set_reminder", {"user_words": "remind me tomorrow at 10 am to check her BP"})
    assert a == {"kind": "reminder", "text": "remind me tomorrow at 10 am to check her BP"}
    assert len(tool_to_action("set_reminder", {"user_words": "y" * 301})["text"]) == 300
    for bad in ({}, {"user_words": ""}, {"user_words": "  "}):
        with pytest.raises(ActionError):
            tool_to_action("set_reminder", bad)


def test_select_patient_by_number_or_name():
    assert tool_to_action("select_patient", {"number": 20}) == {
        "kind": "intent", "intent": {"type": "SELECT_PATIENT", "params": {"patientNumber": 20}}}
    assert intent("select_patient", number="20")["params"] == {"patientNumber": 20}
    assert intent("select_patient", number=1)["params"] == {"patientNumber": 1}
    assert intent("select_patient", number=200)["params"] == {"patientNumber": 200}
    assert tool_to_action("select_patient", {"name": "  Lakshmi Devi "}) == {
        "kind": "intent", "intent": {"type": "SELECT_PATIENT", "params": {"patientQuery": "Lakshmi Devi"}}}


def test_select_patient_rejects_bad_arguments():
    bad_args = (
        {},  # neither
        {"number": 3, "name": "Lakshmi"},  # both
        {"number": 0},
        {"number": 201},
        {"number": -1},
        {"number": "twenty"},
        {"number": "2.5"},
        {"number": 2.5},
        {"number": True},
        {"name": "   "},
        {"name": "a" * 61},
    )
    for bad in bad_args:
        with pytest.raises(ActionError):
            tool_to_action("select_patient", bad)


def test_reply_to_app_prompt_accepts_options_up_to_nine():
    for ans in ("yes", "no", "1", "5", "9"):
        assert tool_to_action("reply_to_app_prompt", {"answer": ans}) == {"kind": "reply", "text": ans}
    for bad in ("0", "10", "maybe"):
        with pytest.raises(ActionError):
            tool_to_action("reply_to_app_prompt", {"answer": bad})
    spec = next(s for s in TOOL_SPECS if s["name"] == "reply_to_app_prompt")
    assert spec["properties"]["answer"]["enum"] == ["yes", "no", "1", "2", "3", "4", "5", "6", "7", "8", "9"]
