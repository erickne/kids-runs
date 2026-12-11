"""Fontes de poses que nao dependem do celular: roteiro sintetico e arquivo de video (replay)."""
from __future__ import annotations

import asyncio
import time
from collections.abc import Callable
from concurrent.futures import Executor

from .engines.base import PoseEngine
from .hub import Hub
from .skeleton import synthetic_people


async def run_synthetic_source(hub: Hub, fps: float = 30.0, count: int = 4,
                               clock: Callable[[], float] = time.monotonic) -> None:
    t0 = clock()
    seq = 0
    interval = 1.0 / fps
    while True:
        t = clock() - t0
        await hub.broadcast({
            "type": "poses", "seq": seq, "t": t * 1000, "infer_ms": 0.0, "dropped": 0, "w": 640, "h": 360,
            "people": [p.to_dict() for p in synthetic_people(t, count)],
        })
        seq += 1
        await asyncio.sleep(interval)


def iter_video_jpegs(path: str, loop: bool = True, max_width: int = 640):
    """Gera (jpeg_bytes, intervalo_s) por quadro. `path` pode ser video ou sequencia de imagens."""
    import cv2  # noqa: PLC0415

    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise FileNotFoundError(f"nao foi possivel abrir o video: {path}")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    interval = 1.0 / fps
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                if not loop:
                    return
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, frame = cap.read()
                if not ok:
                    return
            h, w = frame.shape[:2]
            if w > max_width:
                frame = cv2.resize(frame, (max_width, int(h * max_width / w)))
            ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
            if ok:
                yield buf.tobytes(), interval
    finally:
        cap.release()


async def run_video_source(hub: Hub, engine: PoseEngine, executor: Executor, path: str, loop: bool = True) -> None:
    """Replay: injeta um arquivo de video no pipeline completo de pose, como se fosse o celular."""
    aio = asyncio.get_running_loop()
    frames = iter_video_jpegs(path, loop=loop)
    await aio.run_in_executor(executor, engine.reset)
    seq = 0
    sentinel = object()
    while True:
        started = time.perf_counter()
        item = await aio.run_in_executor(executor, lambda: next(frames, sentinel))
        if item is sentinel:
            break
        jpeg, interval = item
        t0 = time.perf_counter()
        result = await aio.run_in_executor(executor, engine.infer, jpeg)
        infer_ms = (time.perf_counter() - t0) * 1000
        await hub.broadcast({
            "type": "poses", "seq": seq, "t": time.time() * 1000, "infer_ms": round(infer_ms, 1), "dropped": 0,
            "w": result.width, "h": result.height, "people": [p.to_dict() for p in result.people],
        }, jpeg=jpeg)
        seq += 1
        await asyncio.sleep(max(0.0, interval - (time.perf_counter() - started)))
