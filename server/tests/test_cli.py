import pytest
from fastapi.testclient import TestClient

from app.main import AppConfig, create_app
from app.run import build_parser, config_from_args


def parse(*argv):
    return build_parser().parse_args(list(argv))


def test_demo_flag_uses_synthetic_engine_and_source():
    cfg = config_from_args(parse("--demo"))
    assert cfg.engine.name == "synthetic" and cfg.source == "synthetic"


def test_defaults_are_loopback_and_filter_on():
    a = parse()
    assert a.host == "127.0.0.1" and a.port == 8000 and a.allow_any is False and a.engine == "yolo"


def test_video_source_requires_video_arg():
    with pytest.raises(SystemExit):
        config_from_args(parse("--engine", "synthetic", "--source", "video"))


def test_engine_none_config():
    assert config_from_args(parse("--engine", "none")).engine is None


def test_demo_app_streams_poses_without_camera(dist):
    cfg = config_from_args(parse("--demo", "--dist", str(dist)))
    with TestClient(create_app(cfg), client=("127.0.0.1", 1)) as c:
        with c.websocket_connect("/ws/view") as ws:
            assert ws.receive_json()["type"] == "settings"
            msg = ws.receive_json()
            assert msg["type"] == "poses"
        assert c.get("/api/health").json()["source"] == "synthetic"


def test_video_source_without_engine_fails_fast(dist):
    with pytest.raises(RuntimeError):
        with TestClient(create_app(AppConfig(engine=None, source="video", video_path="x.mp4", web_dist=dist))):
            pass
