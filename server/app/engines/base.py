from __future__ import annotations

from typing import Any, Protocol

from ..models import InferResult


class PoseEngine(Protocol):
    name: str

    def infer(self, jpeg: bytes) -> InferResult:
        """Recebe um JPEG e devolve pessoas com ID estavel (tracker)."""
        ...

    def infer_frame(self, frame_bgr: Any) -> InferResult:
        """Como `infer`, mas recebe o quadro BGR (ndarray) ja decodificado: sem JPEG (webcam local)."""
        ...

    def reset(self) -> None:
        """Zera o estado do tracker (nova camera conectada)."""
        ...
