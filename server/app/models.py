"""Tipos de dominio compartilhados (imutaveis)."""
from __future__ import annotations

from dataclasses import dataclass

NUM_KEYPOINTS = 17

# Ordem COCO-17 (a mesma usada pelo YOLO-pose e pelo front).
KEYPOINT_NAMES = (
    "nose", "left_eye", "right_eye", "left_ear", "right_ear",
    "left_shoulder", "right_shoulder", "left_elbow", "right_elbow",
    "left_wrist", "right_wrist", "left_hip", "right_hip",
    "left_knee", "right_knee", "left_ankle", "right_ankle",
)

Keypoint = tuple[float, float, float]  # x, y (0..1 da imagem), confianca


@dataclass(frozen=True)
class Person:
    id: int
    keypoints: tuple[Keypoint, ...]
    box: tuple[float, float, float, float]  # x1, y1, x2, y2 normalizados
    sig: tuple[int, int, int] | None = None  # cor do torso (Lab 0..255) para reidentificar apos cruzamentos

    def __post_init__(self) -> None:
        if len(self.keypoints) != NUM_KEYPOINTS:
            raise ValueError(f"esperados {NUM_KEYPOINTS} keypoints, recebidos {len(self.keypoints)}")

    def to_dict(self) -> dict:
        out: dict = {
            "id": self.id,
            "kp": [[round(x, 4), round(y, 4), round(c, 3)] for x, y, c in self.keypoints],
            "box": [round(v, 4) for v in self.box],
        }
        if self.sig is not None:
            out["sig"] = list(self.sig)
        return out


@dataclass(frozen=True)
class InferResult:
    people: tuple[Person, ...]
    width: int
    height: int
