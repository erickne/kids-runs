"""Aplicacao FastAPI: WebSockets (camera/view), API de settings e arquivos do front."""
from __future__ import annotations

import asyncio
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

from .camera import handle_text, run_camera_session
from .engines.base import PoseEngine
from .hub import Hub
from .protocol import ProtocolError, parse_text
from .security import NetworkGuard
from .sources import FrameGrabber, make_cv2_capture, run_synthetic_source, run_video_source, run_webcam_source

log = logging.getLogger("kidsrun")
DEFAULT_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
PAGES = ("camera", "game", "debug")


@dataclass(frozen=True)
class AppConfig:
    engine: PoseEngine | None = None
    source: str = "camera"           # camera (celular, padrao) | synthetic | video | webcam
    video_path: str | None = None
    web_dist: Path = DEFAULT_DIST
    allow_any: bool = False
    webcam_index: int = 0
    webcam_size: tuple[int, int] = (640, 480)
    webcam_fps: int = 30
    capture_factory: Callable[[], object] | None = None  # injecao em testes (captura falsa)


def create_app(config: AppConfig | None = None) -> FastAPI:
    cfg = config or AppConfig()
    hub = Hub()
    executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="pose")
    grabber: FrameGrabber | None = None
    current = cfg.source
    webcam_task: asyncio.Task | None = None
    lock = asyncio.Lock()

    async def start_webcam() -> None:
        nonlocal grabber, webcam_task
        if cfg.engine is None:
            raise RuntimeError("a webcam exige engine de pose (use --engine yolo)")
        factory = cfg.capture_factory or make_cv2_capture(cfg.webcam_index, cfg.webcam_size, cfg.webcam_fps)
        g = FrameGrabber(factory)
        await asyncio.to_thread(g.start)  # erro claro se a webcam nao abrir
        grabber = g
        webcam_task = asyncio.create_task(run_webcam_source(hub, cfg.engine, executor, g))
        hub.phone_enabled = False

    async def stop_webcam() -> None:
        nonlocal grabber, webcam_task
        if webcam_task is not None:
            webcam_task.cancel()
            await asyncio.gather(webcam_task, return_exceptions=True)
            webcam_task = None
        if grabber is not None:
            await asyncio.to_thread(grabber.stop)
            grabber = None
        hub.phone_enabled = True

    def source_info() -> dict:
        options = ["camera"] + (["webcam"] if cfg.engine is not None else [])
        webcam = None
        if current == "webcam":
            webcam = {
                "index": cfg.webcam_index, "size": f"{cfg.webcam_size[0]}x{cfg.webcam_size[1]}",
                "fps": cfg.webcam_fps, "connected": bool(grabber and grabber.connected),
            }
        return {"source": current, "options": options, "webcam": webcam}

    async def switch_source(name: str) -> dict:
        """Troca a fonte de poses em tempo de execucao: celular (camera) <-> webcam do notebook."""
        nonlocal current
        if name not in ("camera", "webcam"):
            raise ValueError("fonte invalida: use 'camera' ou 'webcam'")
        async with lock:
            if name != current:
                if name == "webcam":
                    await start_webcam()
                else:
                    await stop_webcam()
                    if cfg.engine is not None:
                        await asyncio.get_running_loop().run_in_executor(executor, cfg.engine.reset)
                current = name
                log.info("fonte de poses: %s", name)
            info = source_info()
        await hub.broadcast({"type": "source", **info})
        return info

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        nonlocal current
        tasks: list[asyncio.Task] = []
        if cfg.source == "synthetic":
            tasks.append(asyncio.create_task(run_synthetic_source(hub)))
        elif cfg.source == "video":
            if cfg.engine is None or not cfg.video_path:
                raise RuntimeError("source=video exige engine e video_path")
            tasks.append(asyncio.create_task(run_video_source(hub, cfg.engine, executor, cfg.video_path)))
        elif cfg.source == "webcam":
            await start_webcam()
        try:
            yield
        finally:
            await stop_webcam()
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            executor.shutdown(wait=False, cancel_futures=True)

    app = FastAPI(title="Kids Run", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.hub = hub
    app.add_middleware(NetworkGuard, allow_any=cfg.allow_any)

    # ---------- API ----------
    @app.get("/api/health")
    async def health():
        info = source_info()
        return {
            "webcam": info["webcam"],
            "ok": True,
            "engine": cfg.engine.name if cfg.engine else None,
            "device": getattr(cfg.engine, "device", None),
            "source": info["source"],
            "views": hub.view_count,
        }

    @app.get("/api/source")
    async def get_source():
        return source_info()

    @app.post("/api/source")
    async def post_source(body: dict):
        try:
            return await switch_source(str(body.get("source", "")))
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RuntimeError as exc:  # webcam nao abriu / sem engine: segue na fonte atual
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    @app.get("/api/settings")
    async def get_settings():
        return hub.settings.to_dict()

    @app.post("/api/settings")
    async def post_settings(patch: dict):
        try:
            settings = hub.update_settings(patch)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        await hub.broadcast({"type": "settings", **settings.to_dict()})
        return settings.to_dict()

    # ---------- WebSockets ----------
    @app.websocket("/ws/camera")
    async def ws_camera(ws: WebSocket):
        if cfg.engine is None:
            await ws.close(code=1011, reason="sem engine de pose")
            return
        await run_camera_session(ws, cfg.engine, hub, executor)

    @app.websocket("/ws/view")
    async def ws_view(ws: WebSocket, video: int = 0):
        await ws.accept()
        hub.add_view(ws, wants_video=bool(video))
        await ws.send_text(json.dumps({"type": "settings", **hub.settings.to_dict()}))
        try:
            while True:
                text = await ws.receive_text()
                try:
                    await handle_text(hub, parse_text(text))
                except ProtocolError as exc:
                    await ws.send_text(json.dumps({"type": "error", "message": str(exc)}))
        except WebSocketDisconnect:
            pass
        finally:
            hub.remove_view(ws)

    # ---------- Front compilado ----------
    dist = cfg.web_dist

    def page(name: str):
        f = dist / f"{name}.html"
        if not f.is_file():
            return PlainTextResponse("Front nao compilado. Rode: cd web && npm run build", status_code=503)
        return FileResponse(f)

    @app.get("/")
    async def index():
        return page("index")

    for name in PAGES:
        app.add_api_route(f"/{name}", (lambda n=name: page(n)), methods=["GET"], include_in_schema=False)

    if (dist / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.exception_handler(Exception)
    async def unhandled(_, exc: Exception):  # nao vaza detalhes internos
        log.exception("erro nao tratado")
        return JSONResponse({"error": "internal"}, status_code=500)

    return app
