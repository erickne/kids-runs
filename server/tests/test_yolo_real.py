"""Integracao com o YOLO real. Pulado se ultralytics ou a imagem/pesos nao existirem."""
from pathlib import Path

import pytest

MODELS = Path(__file__).resolve().parent.parent / "models"
pytest.importorskip("ultralytics")
if not (MODELS / "bus.jpg").exists() or not (MODELS / "yolo11n-pose.pt").exists():
    pytest.skip("modelos/imagem de teste ausentes em server/models", allow_module_level=True)

from app.engines.yolo import YoloPoseEngine  # noqa: E402


def test_real_yolo_detects_and_tracks_people():
    eng = YoloPoseEngine(str(MODELS / "yolo11n-pose.pt"), device="cpu")
    jpeg = (MODELS / "bus.jpg").read_bytes()
    first = eng.infer(jpeg)
    second = eng.infer(jpeg)
    assert len(first.people) >= 3
    assert [p.id for p in first.people] == [p.id for p in second.people]  # IDs estaveis
    for p in first.people:
        assert len(p.keypoints) == 17
        assert all(0 <= x <= 1 and 0 <= y <= 1 for x, y, _ in p.keypoints)
