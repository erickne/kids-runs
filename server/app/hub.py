"""Distribui poses/estatisticas/controles para as paginas conectadas (jogo, debug)."""
from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field

from fastapi import WebSocket

from .settings import RuntimeSettings

SEND_TIMEOUT_S = 1.0


@dataclass
class Hub:
    settings: RuntimeSettings = field(default_factory=RuntimeSettings)
    phone_enabled: bool = True  # False quando a fonte ativa e a webcam: quadros do celular sao ignorados (nao misturam poses)
    _views: dict[WebSocket, bool] = field(default_factory=dict)  # ws -> quer video?

    @property
    def view_count(self) -> int:
        return len(self._views)

    @property
    def wants_video(self) -> bool:
        """True se alguma view pediu o JPEG do mini-espelho."""
        return any(self._views.values())

    def add_view(self, ws: WebSocket, wants_video: bool) -> None:
        self._views[ws] = wants_video

    def remove_view(self, ws: WebSocket) -> None:
        self._views.pop(ws, None)

    def update_settings(self, patch: dict) -> RuntimeSettings:
        self.settings = self.settings.updated(patch)
        return self.settings

    async def _send(self, ws: WebSocket, jpeg: bytes | None, text: str | None) -> bool:
        try:
            async with asyncio.timeout(SEND_TIMEOUT_S):
                if jpeg is not None:
                    await ws.send_bytes(jpeg)
                if text is not None:
                    await ws.send_text(text)
            return True
        except Exception:  # cliente lento/desconectado: descarta
            return False

    async def broadcast(self, message: dict, jpeg: bytes | None = None) -> None:
        """Envia `message` (JSON) a todas as views; quem pediu video recebe o JPEG antes."""
        if not self._views:
            return
        text = json.dumps(message, separators=(",", ":"))
        items = list(self._views.items())
        results = await asyncio.gather(*(self._send(ws, jpeg if video else None, text) for ws, video in items))
        for (ws, _), ok in zip(items, results):
            if not ok:
                self.remove_view(ws)
