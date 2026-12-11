from __future__ import annotations

from typing import Protocol

from ..models import InferResult


class PoseEngine(Protocol):
    name: str

    def infer(self, jpeg: bytes) -> InferResult:
        """Recebe um JPEG e devolve pessoas com ID estavel (tracker)."""
        ...

    def reset(self) -> None:
        """Zera o estado do tracker (nova camera conectada)."""
        ...
