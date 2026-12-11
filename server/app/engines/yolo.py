"""YOLO11-pose + ByteTrack (ultralytics). Import tardio: o resto do servidor roda sem torch."""
from __future__ import annotations

from collections.abc import Sequence

import numpy as np

from dataclasses import replace
from pathlib import Path

from ..models import NUM_KEYPOINTS, InferResult, Person
from .appearance import torso_signature

TRACKER_CONFIG = str(Path(__file__).with_name("bytetrack_kids.yaml"))
# O ByteTrack so usa deteccoes fracas (a 2a associacao, que ajuda na oclusao) se elas chegam ate ele:
# o limite do detector fica baixo e `track_high_thresh`/`new_track_thresh` filtram quem entra como pessoa nova.
TRACK_DETECT_CONF = 0.15


def results_to_people(
    ids: Sequence[float] | None,
    xyn: np.ndarray,
    kconf: np.ndarray | None,
    boxes_xyxyn: np.ndarray,
    max_people: int = 8,
    frame_bgr: np.ndarray | None = None,
) -> tuple[Person, ...]:
    """Converte a saida do ultralytics em Person. Pessoas sem ID de tracker sao descartadas
    (ainda nao confirmadas pelo ByteTrack)."""
    if ids is None or len(ids) == 0:
        return ()
    people: list[Person] = []
    for i, pid in enumerate(ids):
        kps = []
        for j in range(NUM_KEYPOINTS):
            x, y = float(xyn[i][j][0]), float(xyn[i][j][1])
            c = float(kconf[i][j]) if kconf is not None else 1.0
            # ultralytics devolve (0,0) para ponto nao visivel
            if x <= 0.0 and y <= 0.0:
                c = 0.0
            kps.append((min(max(x, 0.0), 1.0), min(max(y, 0.0), 1.0), c))
        b = boxes_xyxyn[i]
        people.append(Person(id=int(pid), keypoints=tuple(kps), box=(float(b[0]), float(b[1]), float(b[2]), float(b[3]))))
    people.sort(key=lambda p: p.id)
    people = people[:max_people]
    if frame_bgr is not None:  # so para quem vai ser enviado
        people = [replace(p, sig=torso_signature(frame_bgr, p.keypoints)) for p in people]
    return tuple(people)


def resolve_device(requested: str) -> str:
    if requested != "auto":
        return requested
    try:
        import torch  # noqa: PLC0415
        return "0" if torch.cuda.is_available() else "cpu"
    except ImportError:
        return "cpu"


class YoloPoseEngine:
    name = "yolo"

    def __init__(self, model: str = "yolo11n-pose.pt", device: str = "auto", imgsz: int = 640, conf: float = 0.35):
        try:
            from ultralytics import YOLO  # noqa: PLC0415
        except ImportError as exc:  # pragma: no cover - depende do ambiente
            raise RuntimeError(
                "ultralytics nao instalado. Rode: pip install -r requirements-ml.txt "
                "(instale o PyTorch com CUDA antes) ou use --demo."
            ) from exc
        self.device = resolve_device(device)
        self.imgsz = imgsz
        self.conf = conf
        self._model = YOLO(model)
        self._half = self.device != "cpu"
        self.reset()
        self._warmup()

    def _warmup(self) -> None:
        blank = np.zeros((self.imgsz, self.imgsz, 3), dtype=np.uint8)
        self._model.predict(blank, device=self.device, imgsz=self.imgsz, half=self._half, verbose=False)

    def reset(self) -> None:
        predictor = getattr(self._model, "predictor", None)
        for tracker in getattr(predictor, "trackers", None) or []:
            tracker.reset()

    def infer(self, jpeg: bytes) -> InferResult:
        import cv2  # noqa: PLC0415

        frame = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
        if frame is None:
            raise ValueError("JPEG invalido")
        return self.infer_frame(frame)

    def infer_frame(self, frame: np.ndarray) -> InferResult:
        """Inferencia direto no array BGR (sem encode/decode JPEG)."""
        h, w = frame.shape[:2]
        res = self._model.track(
            frame, persist=True, tracker=TRACKER_CONFIG, device=self.device,
            imgsz=self.imgsz, conf=min(self.conf, TRACK_DETECT_CONF), half=self._half, verbose=False,
        )[0]
        if res.boxes is None or res.keypoints is None or res.boxes.id is None:
            return InferResult(people=(), width=w, height=h)
        kconf = res.keypoints.conf.cpu().numpy() if res.keypoints.conf is not None else None
        people = results_to_people(
            res.boxes.id.cpu().numpy().tolist(),
            res.keypoints.xyn.cpu().numpy(),
            kconf,
            res.boxes.xyxyn.cpu().numpy(),
            frame_bgr=frame,
        )
        return InferResult(people=people, width=w, height=h)
