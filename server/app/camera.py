"""Sessao de um celular enviando quadros: recebe, descarta os antigos, infere o mais novo."""
from __future__ import annotations

import asyncio
import json
import logging
import time
from concurrent.futures import Executor
from dataclasses import dataclass, field

from fastapi import WebSocket, WebSocketDisconnect

from .engines.base import PoseEngine
from .hub import Hub
from .protocol import CONTROL_ACTIONS, FramePacket, ProtocolError, clamp_number, decode_frame, parse_text, validate_control

log = logging.getLogger("kidsrun.camera")


@dataclass
class LatestSlot:
    """Guarda somente o quadro mais recente: se o servidor atrasa, o resto e descartado."""

    _frame: FramePacket | None = None
    dropped: int = 0
    _event: asyncio.Event = field(default_factory=asyncio.Event)

    def put(self, frame: FramePacket) -> None:
        if self._frame is not None:
            self.dropped += 1
        self._frame = frame
        self._event.set()

    async def take(self) -> FramePacket:
        await self._event.wait()
        self._event.clear()
        frame, self._frame = self._frame, None
        assert frame is not None
        return frame


async def handle_text(hub: Hub, msg: dict) -> None:
    kind = msg["type"]
    if kind == "control":
        await hub.broadcast({"type": "control", "action": validate_control(msg)})
    elif kind == "stats":
        fps = clamp_number(msg.get("fps"), 0, 240)
        rtt = clamp_number(msg.get("rtt"), 0, 60_000)
        await hub.broadcast({"type": "stats", "fps": fps, "rtt": rtt})
    elif kind == "settings":
        patch = msg.get("patch")
        if not isinstance(patch, dict):
            raise ProtocolError("patch invalido")
        try:
            settings = hub.update_settings(patch)
        except ValueError as exc:
            raise ProtocolError(str(exc)) from exc
        await hub.broadcast({"type": "settings", **settings.to_dict()})
    else:
        raise ProtocolError(f"tipo desconhecido: {kind}")


async def run_camera_session(ws: WebSocket, engine: PoseEngine, hub: Hub, executor: Executor) -> None:
    await ws.accept()
    loop = asyncio.get_running_loop()
    slot = LatestSlot()
    await loop.run_in_executor(executor, engine.reset)

    async def worker() -> None:
        while True:
            frame = await slot.take()
            if not hub.phone_enabled:  # fonte ativa e outra (ex.: webcam): ignora o celular para nao misturar poses
                await ws.send_text(json.dumps({"type": "ack", "seq": frame.seq, "ignored": True}))
                continue
            started = time.perf_counter()
            try:
                result = await loop.run_in_executor(executor, engine.infer, frame.jpeg)
            except Exception as exc:  # JPEG corrompido etc.: avisa e segue
                log.warning("falha na inferencia: %s", exc)
                await ws.send_text(json.dumps({"type": "ack", "seq": frame.seq, "error": "infer_failed"}))
                continue
            infer_ms = (time.perf_counter() - started) * 1000
            await hub.broadcast(
                {
                    "type": "poses", "seq": frame.seq, "t": frame.t_ms,
                    "infer_ms": round(infer_ms, 1), "dropped": slot.dropped,
                    "w": result.width, "h": result.height,
                    "people": [p.to_dict() for p in result.people],
                },
                jpeg=frame.jpeg,
            )
            await ws.send_text(json.dumps(
                {"type": "ack", "seq": frame.seq, "infer_ms": round(infer_ms, 1), "people": len(result.people)}
            ))

    worker_task = asyncio.create_task(worker())
    try:
        while True:
            message = await ws.receive()
            if message["type"] == "websocket.disconnect":
                break
            try:
                if message.get("bytes") is not None:
                    slot.put(decode_frame(message["bytes"]))
                elif message.get("text") is not None:
                    await handle_text(hub, parse_text(message["text"]))
            except ProtocolError as exc:
                await ws.send_text(json.dumps({"type": "error", "message": str(exc)}))
    except WebSocketDisconnect:
        pass
    finally:
        worker_task.cancel()
        await asyncio.gather(worker_task, return_exceptions=True)


__all__ = ["run_camera_session", "handle_text", "LatestSlot", "CONTROL_ACTIONS"]
