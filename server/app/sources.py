"""Fontes de poses que nao dependem do celular: roteiro sintetico e arquivo de video (replay)."""
from __future__ import annotations

import asyncio
import glob
import logging
import threading
import time
from collections.abc import Callable
from concurrent.futures import Executor
from dataclasses import dataclass
from typing import Any

from .engines.base import PoseEngine
from .hub import Hub
from .skeleton import synthetic_people

log = logging.getLogger("kidsrun.sources")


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


# ---------------------------------------------------------------------------------------------
# Webcam local: captura em thread dedicada (so o quadro mais recente) + inferencia sem JPEG.
# ---------------------------------------------------------------------------------------------
WARMUP_FRAMES = 8            # descartados apos abrir (auto-exposicao/balanco de branco)
MAX_READ_FAILURES = 3        # leituras seguidas falhas antes de reabrir a camera
REOPEN_BACKOFF_S = (0.25, 0.5, 1.0, 2.0, 4.0)
STALL_S = 1.0                # sem quadro novo por tanto tempo -> publica "sem ninguem"
PREVIEW_MAX_WIDTH = 640
PREVIEW_QUALITY = 70
PREVIEW_EVERY = 2            # mini-espelho a cada N quadros (nao pesa na inferencia)


@dataclass(frozen=True)
class CapturedFrame:
    frame: Any    # ndarray BGR
    seq: int      # contador de quadros capturados (nunca zera, nem ao reabrir)
    t_ms: float   # instante da captura (epoch ms)


def list_video_devices() -> list[str]:
    return sorted(glob.glob("/dev/video*"))


def make_cv2_capture(index: int, size: tuple[int, int] = (640, 480), fps: int = 30) -> Callable[[], Any]:
    """Fabrica de capturas OpenCV/V4L2: MJPG se a camera tiver, buffer de 1 quadro."""
    def open_capture():
        import cv2  # noqa: PLC0415

        cap = cv2.VideoCapture(index, cv2.CAP_V4L2)
        if not cap.isOpened():
            cap.release()
            devices = ", ".join(list_video_devices()) or "nenhum /dev/video* encontrado"
            raise RuntimeError(
                f"nao foi possivel abrir a webcam no indice {index}. Dispositivos: {devices}. "
                "Se existirem mas falha, a camera pode estar em uso por outro processo (fuser -v /dev/video*) "
                "ou falta permissao (grupo 'video'); alguns indices sao IR/metadados: tente outro --webcam-index."
            )
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, size[0])
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, size[1])
        cap.set(cv2.CAP_PROP_FPS, fps)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        return cap
    return open_capture


class FrameGrabber:
    """Thread que le a webcam sem parar e guarda so o quadro mais recente.

    Se a leitura falha, reabre com backoff e segue tentando ate `stop()`.
    `open_capture()` devolve algo com `read() -> (ok, frame)` e `release()`.
    """

    def __init__(self, open_capture: Callable[[], Any], warmup_frames: int = WARMUP_FRAMES,
                 backoff: tuple[float, ...] | None = None):
        self._open_capture = open_capture
        self._warmup = warmup_frames
        self._backoff = backoff or REOPEN_BACKOFF_S
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._latest: CapturedFrame | None = None
        self._seq = 0
        self._listener: Callable[[], None] | None = None
        self._thread: threading.Thread | None = None
        self._cap: Any = None
        self.connected = False
        self.reopens = 0

    def set_listener(self, listener: Callable[[], None] | None) -> None:
        self._listener = listener

    def latest(self) -> CapturedFrame | None:
        with self._lock:
            return self._latest

    def _open(self) -> Any:
        cap = self._open_capture()
        for _ in range(self._warmup):  # descarta os primeiros quadros
            try:
                cap.read()
            except Exception:  # noqa: BLE001
                break
        return cap

    def start(self) -> None:
        """Abre a camera (erro claro se nao abrir) e inicia a thread."""
        self._cap = self._open()
        self.connected = True
        self._thread = threading.Thread(target=self._run, name="webcam-capture", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=3.0)

    @staticmethod
    def _release(cap: Any) -> None:
        try:
            if cap is not None:
                cap.release()
        except Exception:  # noqa: BLE001
            pass

    def _reopen(self) -> Any:
        attempt = 0
        while not self._stop.is_set():
            if self._stop.wait(self._backoff[min(attempt, len(self._backoff) - 1)]):
                return None
            try:
                cap = self._open()
                log.info("webcam reaberta")
                return cap
            except Exception as exc:  # noqa: BLE001
                attempt += 1
                log.warning("webcam: falha ao reabrir (%s); tentativa %d", exc, attempt)
        return None

    def _run(self) -> None:
        cap, failures = self._cap, 0
        while not self._stop.is_set():
            try:
                ok, frame = cap.read()
            except Exception:  # noqa: BLE001
                ok, frame = False, None
            if ok and frame is not None:
                failures = 0
                with self._lock:
                    self._seq += 1
                    self._latest = CapturedFrame(frame, self._seq, time.time() * 1000)
                if self._listener is not None:
                    try:
                        self._listener()
                    except Exception:  # noqa: BLE001 - loop do asyncio ja fechado
                        pass
                continue
            failures += 1
            if failures < MAX_READ_FAILURES:
                self._stop.wait(0.05)
                continue
            log.warning("webcam parou de entregar quadros; reabrindo")
            self.connected = False
            self._release(cap)
            cap = self._reopen()
            if cap is None:
                break
            self.connected, failures = True, 0
            self.reopens += 1
        self.connected = False
        self._release(cap)


def encode_preview(frame: Any, max_width: int = PREVIEW_MAX_WIDTH, quality: int = PREVIEW_QUALITY) -> bytes | None:
    """JPEG reduzido so para o mini-espelho (nunca no caminho da inferencia)."""
    import cv2  # noqa: PLC0415

    h, w = frame.shape[:2]
    if w > max_width:
        frame = cv2.resize(frame, (max_width, int(h * max_width / w)))
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return buf.tobytes() if ok else None


async def run_webcam_source(hub: Hub, engine: PoseEngine, executor: Executor, grabber: FrameGrabber,
                            stall_s: float | None = None, preview_every: int = PREVIEW_EVERY) -> None:
    """Pega o quadro mais novo da webcam, infere direto no array e publica as poses no hub."""
    stall_s = STALL_S if stall_s is None else stall_s
    aio = asyncio.get_running_loop()
    event = asyncio.Event()
    grabber.set_listener(lambda: aio.call_soon_threadsafe(event.set))
    await aio.run_in_executor(executor, engine.reset)
    seq = inferred = last_seq = 0
    size = (0, 0)
    stalled = False
    try:
        while True:
            timed_out = False
            try:
                await asyncio.wait_for(event.wait(), stall_s)
            except TimeoutError:
                timed_out = True
            event.clear()
            cap = grabber.latest()
            if cap is None or cap.seq == last_seq:
                if timed_out:  # camera parada/reabrindo: o jogo ve "sem ninguem"
                    if not stalled:
                        stalled = True
                        await aio.run_in_executor(executor, engine.reset)
                    await hub.broadcast({
                        "type": "poses", "seq": seq, "t": time.time() * 1000, "infer_ms": 0.0, "cap_ms": 0.0,
                        "dropped": max(0, last_seq - inferred), "w": size[0], "h": size[1], "people": [],
                    })
                    seq += 1
                continue
            stalled = False
            last_seq = cap.seq
            jpeg_job = None
            if hub.wants_video and inferred % preview_every == 0:  # encode em paralelo, fora do executor de pose
                jpeg_job = aio.run_in_executor(None, encode_preview, cap.frame)
            t0 = time.perf_counter()
            try:
                result = await aio.run_in_executor(executor, engine.infer_frame, cap.frame)
            except Exception as exc:  # noqa: BLE001 - uma falha nao derruba a fonte
                log.warning("falha na inferencia (webcam): %s", exc)
                if jpeg_job is not None:
                    await asyncio.gather(jpeg_job, return_exceptions=True)
                continue
            infer_ms = (time.perf_counter() - t0) * 1000
            inferred += 1
            jpeg = None
            if jpeg_job is not None:
                try:
                    jpeg = await jpeg_job
                except Exception as exc:  # noqa: BLE001
                    log.warning("falha no JPEG do mini-espelho: %s", exc)
            size = (result.width, result.height)
            await hub.broadcast({
                "type": "poses", "seq": seq, "t": cap.t_ms, "infer_ms": round(infer_ms, 1),
                "cap_ms": round(time.time() * 1000 - cap.t_ms, 1), "dropped": cap.seq - inferred,
                "w": result.width, "h": result.height, "people": [p.to_dict() for p in result.people],
            }, jpeg=jpeg)
            seq += 1
    finally:
        grabber.set_listener(None)
