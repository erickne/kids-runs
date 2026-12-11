import json

from app.protocol import encode_frame
from tests.conftest import FakeEngine


def drain_until(ws, kind, limit=10):
    for _ in range(limit):
        msg = ws.receive()
        if msg.get("text") and json.loads(msg["text"]).get("type") == kind:
            return json.loads(msg["text"])
    raise AssertionError(f"nao chegou {kind}")


def test_frame_produces_ack_and_poses(client, engine):
    with client.websocket_connect("/ws/view") as view, client.websocket_connect("/ws/camera") as cam:
        view.receive_json()  # settings
        cam.send_bytes(encode_frame(7, 1000.0, b"jpeg-bytes"))
        ack = cam.receive_json()
        assert ack["type"] == "ack" and ack["seq"] == 7 and ack["people"] == 2
        poses = view.receive_json()
        assert poses["type"] == "poses" and poses["seq"] == 7 and poses["t"] == 1000.0
        assert [p["id"] for p in poses["people"]] == [1, 2]
        assert len(poses["people"][0]["kp"]) == 17
        assert poses["w"] == 640 and poses["h"] == 360
    assert engine.calls == [b"jpeg-bytes"] and engine.resets >= 1


def test_view_with_video_flag_receives_jpeg_first(client):
    with client.websocket_connect("/ws/view?video=1") as view, client.websocket_connect("/ws/camera") as cam:
        view.receive_json()
        cam.send_bytes(encode_frame(1, 5.0, b"JPEGDATA"))
        first = view.receive()
        assert first["bytes"] == b"JPEGDATA"
        assert json.loads(view.receive()["text"])["type"] == "poses"


def test_view_without_video_flag_gets_no_binary(client):
    with client.websocket_connect("/ws/view") as view, client.websocket_connect("/ws/camera") as cam:
        view.receive_json()
        cam.send_bytes(encode_frame(1, 5.0, b"JPEGDATA"))
        msg = view.receive()
        assert msg.get("bytes") is None and json.loads(msg["text"])["type"] == "poses"


def test_malformed_frame_gets_error_and_connection_survives(client):
    with client.websocket_connect("/ws/camera") as cam:
        cam.send_bytes(b"tiny")
        assert cam.receive_json()["type"] == "error"
        cam.send_bytes(encode_frame(1, 1.0, b"ok"))
        assert cam.receive_json()["type"] == "ack"


def test_inference_failure_reports_and_continues(dist):
    from fastapi.testclient import TestClient
    from app.main import AppConfig, create_app
    eng = FakeEngine(fail_on=b"bad")
    with TestClient(create_app(AppConfig(engine=eng, web_dist=dist)), client=("127.0.0.1", 1)) as c:
        with c.websocket_connect("/ws/camera") as cam:
            cam.send_bytes(encode_frame(1, 1.0, b"bad"))
            assert cam.receive_json() == {"type": "ack", "seq": 1, "error": "infer_failed"}
            cam.send_bytes(encode_frame(2, 2.0, b"good"))
            assert cam.receive_json()["seq"] == 2


def test_control_from_camera_is_broadcast(client):
    with client.websocket_connect("/ws/view") as view, client.websocket_connect("/ws/camera") as cam:
        view.receive_json()
        cam.send_text(json.dumps({"type": "control", "action": "start"}))
        assert view.receive_json() == {"type": "control", "action": "start"}


def test_invalid_control_rejected(client):
    with client.websocket_connect("/ws/camera") as cam:
        cam.send_text(json.dumps({"type": "control", "action": "rm -rf"}))
        assert cam.receive_json()["type"] == "error"


def test_stats_are_sanitized_and_forwarded(client):
    with client.websocket_connect("/ws/view") as view, client.websocket_connect("/ws/camera") as cam:
        view.receive_json()
        cam.send_text(json.dumps({"type": "stats", "fps": 22.5, "rtt": "lixo"}))
        assert view.receive_json() == {"type": "stats", "fps": 22.5, "rtt": None}


def test_unknown_message_type_error(client):
    with client.websocket_connect("/ws/camera") as cam:
        cam.send_text(json.dumps({"type": "teleport"}))
        assert cam.receive_json()["type"] == "error"


def test_view_can_send_control_and_settings(client):
    with client.websocket_connect("/ws/view") as a, client.websocket_connect("/ws/view") as b:
        a.receive_json(); b.receive_json()
        a.send_text(json.dumps({"type": "settings", "patch": {"flipX": False}}))
        assert a.receive_json()["flipX"] is False and b.receive_json()["flipX"] is False
        a.send_text(json.dumps({"type": "settings", "patch": {"flipX": "x"}}))
        assert a.receive_json()["type"] == "error"


def test_camera_closed_when_no_engine(dist):
    import pytest
    from fastapi.testclient import TestClient
    from starlette.websockets import WebSocketDisconnect
    from app.main import AppConfig, create_app
    with TestClient(create_app(AppConfig(engine=None, web_dist=dist)), client=("127.0.0.1", 1)) as c:
        with pytest.raises(WebSocketDisconnect) as e:
            with c.websocket_connect("/ws/camera"):
                pass
        assert e.value.code == 1011


def test_latest_slot_drops_stale_frames():
    import asyncio
    from app.camera import LatestSlot
    from app.protocol import FramePacket

    async def scenario():
        slot = LatestSlot()
        for i in range(5):
            slot.put(FramePacket(seq=i, t_ms=0.0, jpeg=b"x"))
        frame = await slot.take()
        return frame.seq, slot.dropped

    assert asyncio.run(scenario()) == (4, 4)
