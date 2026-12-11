"""Assinatura de aparencia (cor da roupa) para reidentificar criancas que se cruzam.

O ByteTrack so usa movimento/sobreposicao; quando duas criancas se tapam ele pode trocar os IDs.
A cor do torso (mediana Lab) e barata e estavel o bastante para o cliente desempatar.
"""
from __future__ import annotations

from collections.abc import Sequence

import numpy as np

MIN_KP_CONF = 0.4
MIN_PIXELS = 24
MAX_SIDE = 32
Signature = tuple[int, int, int]  # L, a, b (escala 0..255 do OpenCV)


def torso_box(
    keypoints: Sequence[Sequence[float]], width: int, height: int
) -> tuple[int, int, int, int] | None:
    """Retangulo do miolo do torso (x0, y0, x1, y1) em pixels, ou None se os ombros nao estao visiveis."""
    ls, rs, lh, rh = keypoints[5], keypoints[6], keypoints[11], keypoints[12]
    if ls[2] < MIN_KP_CONF or rs[2] < MIN_KP_CONF:
        return None
    sx0, sx1 = sorted((ls[0], rs[0]))
    sy = (ls[1] + rs[1]) / 2
    shoulder_w = sx1 - sx0
    if shoulder_w * width < 6:
        return None
    if lh[2] >= MIN_KP_CONF and rh[2] >= MIN_KP_CONF:
        hy = (lh[1] + rh[1]) / 2
    else:
        hy = sy + shoulder_w * 1.3 * width / height  # sem quadril: tronco ~1,3x a largura dos ombros
    if hy <= sy:
        return None
    # miolo: 60% central da largura dos ombros, do 15% ao 75% da altura do tronco
    cx = (sx0 + sx1) / 2
    half = shoulder_w * 0.3
    y0 = sy + (hy - sy) * 0.15
    y1 = sy + (hy - sy) * 0.75
    x0p, x1p = int((cx - half) * width), int((cx + half) * width)
    y0p, y1p = int(y0 * height), int(y1 * height)
    x0p, y0p = max(0, x0p), max(0, y0p)
    x1p, y1p = min(width, x1p), min(height, y1p)
    if (x1p - x0p) * (y1p - y0p) < MIN_PIXELS:
        return None
    return x0p, y0p, x1p, y1p


def torso_signature(frame_bgr: np.ndarray, keypoints: Sequence[Sequence[float]]) -> Signature | None:
    """Mediana Lab do torso. `keypoints` = 17 x (x, y, conf) normalizados."""
    import cv2  # noqa: PLC0415

    h, w = frame_bgr.shape[:2]
    box = torso_box(keypoints, w, h)
    if box is None:
        return None
    x0, y0, x1, y1 = box
    crop = frame_bgr[y0:y1, x0:x1]
    if crop.shape[0] > MAX_SIDE or crop.shape[1] > MAX_SIDE:  # em 720p/1080p o crop e grande: reduz antes da mediana
        crop = cv2.resize(crop, (min(crop.shape[1], MAX_SIDE), min(crop.shape[0], MAX_SIDE)), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB).reshape(-1, 3)
    med = np.median(lab, axis=0)
    return int(med[0]), int(med[1]), int(med[2])
