from __future__ import annotations

import time
from collections.abc import Callable

from ..models import InferResult
from ..skeleton import synthetic_people


class SyntheticEngine:
    """Ignora a imagem e devolve o roteiro sintetico. Serve para rodar o pipeline sem GPU."""

    name = "synthetic"

    def __init__(self, clock: Callable[[], float] = time.monotonic, count: int = 4):
        self._clock = clock
        self._count = count
        self._t0 = clock()

    def reset(self) -> None:
        self._t0 = self._clock()

    def infer(self, jpeg: bytes) -> InferResult:
        return InferResult(people=synthetic_people(self._clock() - self._t0, self._count), width=640, height=360)

    def infer_frame(self, frame_bgr) -> InferResult:
        return self.infer(b"")
