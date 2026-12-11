"""Gerador de esqueletos COCO-17 sinteticos (demo e testes)."""
from __future__ import annotations

import math

from .models import Keypoint, Person

TORSO = 0.17  # distancia ombro->quadril, em fracao da altura da imagem


def synth_skeleton(
    cx: float,
    hip_y: float = 0.55,
    torso: float = TORSO,
    arms_up: bool = False,
    hip_dy: float = 0.0,
    conf: float = 0.95,
) -> tuple[Keypoint, ...]:
    """Esqueleto de pe. `hip_dy` e o deslocamento vertical do quadril em fracoes do tronco
    (negativo = subiu/pulou, positivo = desceu/agachou)."""
    hy = hip_y + hip_dy * torso
    sy = hy - torso
    sw, hw = 0.05, 0.035
    squat = max(0.0, hip_dy)               # joelhos abrem ao agachar
    lift = max(0.0, -hip_dy)               # pes sobem ao pular

    if arms_up:
        elbow_dy, wrist_dy = -0.06, -0.16
    else:
        elbow_dy, wrist_dy = 0.08, 0.16

    def kp(x: float, y: float) -> Keypoint:
        return (x, y, conf)

    pts = [
        kp(cx, sy - 0.07),                                   # nose
        kp(cx - 0.012, sy - 0.08), kp(cx + 0.012, sy - 0.08),  # eyes
        kp(cx - 0.03, sy - 0.07), kp(cx + 0.03, sy - 0.07),    # ears
        kp(cx - sw, sy), kp(cx + sw, sy),                      # shoulders
        kp(cx - sw - 0.01, sy + elbow_dy), kp(cx + sw + 0.01, sy + elbow_dy),
        kp(cx - sw - 0.015, sy + wrist_dy), kp(cx + sw + 0.015, sy + wrist_dy),
        kp(cx - hw, hy), kp(cx + hw, hy),                      # hips
        kp(cx - hw - 0.02 * squat, hy + 0.10 - 0.05 * squat),
        kp(cx + hw + 0.02 * squat, hy + 0.10 - 0.05 * squat),  # knees
        kp(cx - hw, hy + 0.20 - 0.10 * squat - 0.02 * lift),
        kp(cx + hw, hy + 0.20 - 0.10 * squat - 0.02 * lift),   # ankles
    ]
    return tuple(pts)


def bbox_of(kps: tuple[Keypoint, ...], pad: float = 0.02) -> tuple[float, float, float, float]:
    xs = [k[0] for k in kps]
    ys = [k[1] for k in kps]
    return (max(0.0, min(xs) - pad), max(0.0, min(ys) - pad), min(1.0, max(xs) + pad), min(1.0, max(ys) + pad))


def person_from(pid: int, **kwargs) -> Person:
    kps = synth_skeleton(**kwargs)
    return Person(id=pid, keypoints=kps, box=bbox_of(kps))


def synthetic_people(t: float, count: int = 4) -> tuple[Person, ...]:
    """Roteiro deterministico: cada jogador entra levantando os bracos, depois anda de um
    lado para o outro, pula e agacha em ritmos diferentes."""
    people: list[Person] = []
    for i in range(count):
        join_at = 0.5 + 0.9 * i
        if t < join_at:
            continue  # ainda nao entrou no quadro
        local = t - join_at
        arms_up = local < 1.2
        cx = 0.5 + 0.32 * math.sin(0.5 * t + i * 1.7)
        hip_dy = 0.0
        if not arms_up:
            hop_period = 3.0 + 0.7 * i
            hp = (t % hop_period)
            if hp < 0.55:
                hip_dy = -0.42 * math.sin(math.pi * hp / 0.55)
            crouch_period = 5.0 + 0.9 * i
            cp = ((t + 1.3 * i) % crouch_period)
            if cp < 0.9:
                hip_dy = 0.38 * math.sin(math.pi * cp / 0.9)
        people.append(person_from(101 + i, cx=cx, arms_up=arms_up, hip_dy=hip_dy))
    return tuple(people)
