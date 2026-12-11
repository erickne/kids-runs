"""Troca da fonte de poses em tempo de execucao (celular <-> webcam do notebook)."""
import time

import pytest
from fastapi.testclient import TestClient

from app.main import AppConfig, create_app
from app.protocol import encode_frame
from tests.test_webcam_source import FakeCapture, FrameEngine


def make_app(dist, engine, factory=lambda: FakeCapture(delay=0.002), source="camera"):
    return create_app(AppConfig(engine=engine, source=source, web_dist=dist, capture_factory=factory))


def client(app):
    return TestClient(app, client=("127.0.0.1", 1))


def poses(ws, n=3, timeout=3.0):
    got, end = [], time.time() + timeout
    while len(got) < n and time.time() < end:
        m = ws.receive_json()
        if m.get("type") == "poses":
            got.append(m)
    return got


def test_default_is_phone_and_lists_both_options(dist):
    with client(make_app(dist, FrameEngine())) as c:
        info = c.get("/api/source").json()
        assert info["source"] == "camera" and info["options"] == ["camera", "webcam"] and info["webcam"] is None


def test_switch_to_webcam_starts_publishing_poses_and_notifies_views(dist):
    with client(make_app(dist, FrameEngine())) as c, c.websocket_connect("/ws/view") as ws:
        assert ws.receive_json()["type"] == "settings"
        r = c.post("/api/source", json={"source": "webcam"})
        assert r.status_code == 200 and r.json()["source"] == "webcam" and r.json()["webcam"]["connected"] is True
        seen = []
        for _ in range(40):
            m = ws.receive_json()
            seen.append(m["type"])
            if m["type"] == "poses":
                break
        assert "source" in seen and seen[-1] == "poses"
        assert c.get("/api/health").json()["source"] == "webcam"


def test_switch_back_to_phone_stops_webcam_and_releases_it(dist):
    caps = []

    def factory():
        cap = FakeCapture(delay=0.002)
        caps.append(cap)
        return cap

    with client(make_app(dist, FrameEngine(), factory)) as c:
        assert c.post("/api/source", json={"source": "webcam"}).status_code == 200
        assert c.post("/api/source", json={"source": "camera"}).status_code == 200
        assert c.get("/api/source").json()["source"] == "camera"
        assert all(cap.released for cap in caps)


def test_phone_frames_are_used_only_when_phone_is_the_source(dist):
    engine = FrameEngine()
    with client(make_app(dist, engine)) as c, c.websocket_connect("/ws/camera") as cam:
        cam.send_bytes(encode_frame(1, 1.0, b"a"))
        assert cam.receive_json().get("ignored") is None
        assert c.post("/api/source", json={"source": "webcam"}).status_code == 200
        cam.send_bytes(encode_frame(2, 2.0, b"b"))
        assert cam.receive_json()["ignored"] is True
        assert c.post("/api/source", json={"source": "camera"}).status_code == 200
        cam.send_bytes(encode_frame(3, 3.0, b"c"))
        assert cam.receive_json().get("ignored") is None
    assert engine.jpeg_calls == 2


def test_webcam_failure_keeps_the_current_source_with_a_clear_error(dist):
    def boom():
        raise RuntimeError("camera em uso")

    with client(make_app(dist, FrameEngine(), boom)) as c:
        r = c.post("/api/source", json={"source": "webcam"})
        assert r.status_code == 409 and "camera em uso" in r.json()["detail"]
        assert c.get("/api/source").json()["source"] == "camera"


def test_invalid_source_is_rejected(dist):
    with client(make_app(dist, FrameEngine())) as c:
        assert c.post("/api/source", json={"source": "satelite"}).status_code == 422


def test_without_engine_only_phone_is_offered_and_webcam_is_refused(dist):
    with client(create_app(AppConfig(engine=None, web_dist=dist))) as c:
        assert c.get("/api/source").json()["options"] == ["camera"]
        assert c.post("/api/source", json={"source": "webcam"}).status_code == 409


def test_switching_to_the_same_source_is_a_noop(dist):
    with client(make_app(dist, FrameEngine())) as c:
        assert c.post("/api/source", json={"source": "camera"}).json()["source"] == "camera"
