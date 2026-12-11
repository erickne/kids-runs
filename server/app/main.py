"""Aplicacao FastAPI: WebSockets (camera/view), API de settings e arquivos do front."""
from __future__ import annotations

import asyncio
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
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
from .sources import run_synthetic_source, run_video_source

log = logging.getLogger("kidsrun")
DEFAULT_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
PAGES = ("camera", "game", "debug")


@dataclass(frozen=True)
class AppConfig:
    engine: PoseEngine | None = None
    source: str = "camera"           # camera | synthetic | video
    video_path: str | None = None
    web_dist: Path = DEFAULT_DIST
    allow_any: bool = False


def create_app(config: AppConfig | None = None) -> FastAPI:
    cfg = config or AppConfig()
    hub = Hub()
    executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="pose")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        tasks: list[asyncio.Task] = []
        if cfg.source == "synthetic":
            tasks.append(asyncio.create_task(run_synthetic_source(hub)))
        elif cfg.source == "video":
            if cfg.engine is None or not cfg.video_path:
                raise RuntimeError("source=video exige engine e video_path")
            tasks.append(asyncio.create_task(run_video_source(hub, cfg.engine, executor, cfg.video_path)))
        try:
            yield
        finally:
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
        return {
            "ok": True,
            "engine": cfg.engine.name if cfg.engine else None,
            "device": getattr(cfg.engine, "device", None),
            "source": cfg.source,
            "views": hub.view_count,
        }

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
