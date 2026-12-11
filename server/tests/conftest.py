from __future__ import annotations

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import AppConfig, create_app
from app.models import InferResult
from app.skeleton import person_from


class FakeEngine:
    """Engine deterministica: devolve sempre 2 pessoas; registra chamadas."""

    name = "fake"

    def __init__(self, fail_on: bytes | None = None):
        self.calls: list[bytes] = []
        self.resets = 0
        self.fail_on = fail_on

    def reset(self) -> None:
        self.resets += 1

    def infer(self, jpeg: bytes) -> InferResult:
        self.calls.append(jpeg)
        if self.fail_on is not None and jpeg == self.fail_on:
            raise ValueError("jpeg invalido")
        return InferResult(people=(person_from(1, cx=0.3), person_from(2, cx=0.7, arms_up=True)), width=640, height=360)


@pytest.fixture
def engine() -> FakeEngine:
    return FakeEngine()


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    d = tmp_path / "dist"
    (d / "assets").mkdir(parents=True)
    for name in ("index", "camera", "game", "debug"):
        (d / f"{name}.html").write_text(f"<html>{name}</html>")
    (d / "assets" / "app.js").write_text("console.log(1)")
    return d


@pytest.fixture
def client(engine, dist):
    app = create_app(AppConfig(engine=engine, web_dist=dist))
    with TestClient(app, client=("127.0.0.1", 50000)) as c:
        yield c
