"""Fonte webcam com captura falsa (sem hardware)."""
import threading
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

import app.sources as sources
from app.main import AppConfig, create_app
from app.models import InferResult
from app.run import build_parser, config_from_args
from app.skeleton import person_from
from app.sources import FrameGrabber


class FakeCapture:
    """read() entrega quadros numerados (valor = indice); depois de `n` falha (simula cabo solto)."""

    def __init__(self, n=10_000, delay=0.002, start=0):
        self.i, self.n, self.delay, self.released = start, n, delay, False

    def read(self):
        if self.i >= self.n:
            return False, None
        time.sleep(self.delay)
        self.i += 1
        return True, np.full((48, 64, 3), self.i % 250, np.uint8)

    def release(self):
        self.released = True


class FrameEngine:
    name = "fake"

    def __init__(self, delay=0.0):
        self.seen, self.delay, self.resets, self.jpeg_calls = [], delay, 0, 0

    def reset(self):
        self.resets += 1

    def infer(self, jpeg):
        self.jpeg_calls += 1
        return InferResult(people=(), width=1, height=1)

    def infer_frame(self, frame):
        time.sleep(self.delay)
        self.seen.append(int(frame[0, 0, 0]))
        return InferResult(people=(person_from(1, cx=0.5),), width=frame.shape[1], height=frame.shape[0])


def webcam_app(dist, engine, factory):
    return create_app(AppConfig(engine=engine, source="webcam", web_dist=dist, capture_factory=factory))


def view(c, video=0):
    return c.websocket_connect(f"/ws/view?video={video}")


def next_poses(ws, limit=400):
    for _ in range(limit):
        m = ws.receive()
        if m.get("text") and '"poses"' in m["text"]:
            import json
            return json.loads(m["text"])
    raise AssertionError("sem poses")


def test_grabber_keeps_only_latest_frame_and_skips_warmup():
    cap = FakeCapture(delay=0.001)
    g = FrameGrabber(lambda: cap, warmup_frames=5)
    g.start()
    time.sleep(0.1)
    first = g.latest()
    assert first is not None and first.seq >= 1
    assert cap.i >= 5 + first.seq - 1   # os 5 primeiros foram descartados e nao contam em seq
    time.sleep(0.05)
    assert g.latest().seq > first.seq   # so existe 1 quadro guardado, sempre o mais novo
    g.stop()
    assert cap.released


def test_grabber_raises_clear_error_when_open_fails():
    def boom():
        raise RuntimeError("nao foi possivel abrir a webcam no indice 9")
    with pytest.raises(RuntimeError, match="indice 9"):
        FrameGrabber(boom).start()


def test_grabber_reopens_after_failure():
    caps = []

    def factory():
        c = FakeCapture(n=5 if not caps else 10_000, delay=0.001)
        caps.append(c)
        return c
    g = FrameGrabber(factory, warmup_frames=0, backoff=(0.01,))
    g.start()
    deadline = time.time() + 3
    while time.time() < deadline and not (g.reopens >= 1 and g.latest().seq > 6):
        time.sleep(0.01)
    g.stop()
    assert g.reopens >= 1 and len(caps) >= 2 and caps[0].released


def test_pipeline_message_has_cap_ms_and_uses_latest_frame_only(dist):
    eng = FrameEngine(delay=0.05)  # inferencia lenta: o resto deve ser descartado
    with TestClient(webcam_app(dist, eng, lambda: FakeCapture(delay=0.002)), client=("127.0.0.1", 1)) as c:
        with view(c) as ws:
            msgs = [next_poses(ws) for _ in range(5)]
    m = msgs[-1]
    assert m["type"] == "poses" and {"seq", "t", "infer_ms", "cap_ms", "dropped", "w", "h", "people"} <= m.keys()
    assert m["w"] == 64 and m["h"] == 48 and len(m["people"]) == 1
    assert m["infer_ms"] >= 40 and m["cap_ms"] >= 0 and m["dropped"] > 0
    assert len(eng.seen) < 100  # nao inferiu tudo o que foi capturado
    assert eng.jpeg_calls == 0   # nunca passou por JPEG


def test_jpeg_only_when_a_viewer_wants_video(dist, monkeypatch):
    calls = []
    monkeypatch.setattr(sources, "encode_preview", lambda frame: calls.append(1) or b"\xff\xd8jpeg")
    eng = FrameEngine()
    with TestClient(webcam_app(dist, eng, lambda: FakeCapture(delay=0.005)), client=("127.0.0.1", 1)) as c:
        with view(c, video=0) as ws:
            for _ in range(6):
                m = ws.receive()
                assert m.get("bytes") is None
        assert calls == []                       # ninguem quer video: nao codifica
        with view(c, video=1) as ws:
            got_bytes = False
            for _ in range(40):
                if ws.receive().get("bytes"):
                    got_bytes = True
                    break
            assert got_bytes and calls


def test_publishes_empty_people_when_camera_dies_then_recovers(dist, monkeypatch):
    monkeypatch.setattr(sources, "STALL_S", 0.2)
    monkeypatch.setattr(sources, "REOPEN_BACKOFF_S", (0.05,))
    caps = []

    def factory():
        caps.append(FakeCapture(n=30 if len(caps) == 0 else 10_000, delay=0.002))
        if len(caps) == 2:
            time.sleep(0.6)  # demora a voltar
        return caps[-1]
    eng = FrameEngine()
    app = create_app(AppConfig(engine=eng, source="webcam", web_dist=dist, capture_factory=factory))
    with TestClient(app, client=("127.0.0.1", 1)) as c:
        with view(c) as ws:
            seen_empty = seen_back = False
            for _ in range(600):
                m = next_poses(ws)
                if not m["people"]:
                    seen_empty = True
                elif seen_empty:
                    seen_back = True
                    break
    assert seen_empty and seen_back and len(caps) >= 2


def test_health_reports_webcam_source_and_index(dist):
    cfg = AppConfig(engine=FrameEngine(), source="webcam", web_dist=dist, webcam_index=2,
                    capture_factory=lambda: FakeCapture())
    with TestClient(create_app(cfg), client=("127.0.0.1", 1)) as c:
        h = c.get("/api/health").json()
    assert h["source"] == "webcam" and h["webcam"]["index"] == 2 and h["webcam"]["connected"] is True


def test_webcam_startup_fails_with_clear_error(dist):
    def boom():
        raise RuntimeError("nao foi possivel abrir a webcam no indice 7")
    with pytest.raises(RuntimeError, match="indice 7"):
        with TestClient(webcam_app(dist, FrameEngine(), boom)):
            pass


def test_phone_ws_camera_is_acked_but_ignored_while_webcam_is_active(dist, engine):
    """Com a webcam ativa o celular segue conectado (ack), mas nao e inferido: nao mistura poses."""
    from app.protocol import encode_frame  # noqa: PLC0415
    cfg = AppConfig(engine=engine, source="webcam", web_dist=dist, capture_factory=lambda: FakeCapture())
    with TestClient(create_app(cfg), client=("127.0.0.1", 1)) as c, c.websocket_connect("/ws/camera") as cam:
        cam.send_bytes(encode_frame(5, 123.0, b"jpegbytes"))
        ack = cam.receive_json()
        assert ack["type"] == "ack" and ack["seq"] == 5 and ack["ignored"] is True
    assert engine.calls == []


def test_cli_defaults_keep_phone_camera_and_webcam_flags():
    a = build_parser().parse_args([])
    assert a.source == "camera" and a.webcam_index == 0 and a.webcam_size == (640, 480) and a.webcam_fps == 30
    cfg = config_from_args(build_parser().parse_args(
        ["--engine", "synthetic", "--source", "webcam", "--webcam-index", "2", "--webcam-size", "1280x720"]))
    assert cfg.source == "webcam" and cfg.webcam_index == 2 and cfg.webcam_size == (1280, 720)
    with pytest.raises(SystemExit):
        build_parser().parse_args(["--webcam-size", "abc"])
    with pytest.raises(SystemExit):
        config_from_args(build_parser().parse_args(["--engine", "none", "--source", "webcam"]))
