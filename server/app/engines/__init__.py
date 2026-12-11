from __future__ import annotations

from .base import PoseEngine
from .synthetic import SyntheticEngine


def create_engine(name: str, **kwargs) -> PoseEngine | None:
    if name == "none":
        return None
    if name == "synthetic":
        return SyntheticEngine()
    if name == "yolo":
        from .yolo import YoloPoseEngine  # import tardio (torch)
        return YoloPoseEngine(**kwargs)
    raise ValueError(f"engine desconhecida: {name}")


__all__ = ["PoseEngine", "SyntheticEngine", "create_engine"]
