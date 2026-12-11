"""Formato de mensagens entre celular, servidor e jogo.

Celular -> servidor (WebSocket binario): cabecalho de 12 bytes + JPEG.
    uint32 big-endian  seq        (numero do quadro)
    float64 big-endian t_ms       (relogio do celular, ms)
Mensagens de texto sao JSON ({"type": ...}).
"""
from __future__ import annotations

import json
import struct
from dataclasses import dataclass

HEADER = struct.Struct(">Id")
HEADER_SIZE = HEADER.size  # 12
MAX_FRAME_BYTES = 1_500_000
CONTROL_ACTIONS = frozenset({"start", "restart", "lobby"})


class ProtocolError(ValueError):
    pass


@dataclass(frozen=True)
class FramePacket:
    seq: int
    t_ms: float
    jpeg: bytes


def encode_frame(seq: int, t_ms: float, jpeg: bytes) -> bytes:
    return HEADER.pack(seq, t_ms) + jpeg


def decode_frame(data: bytes) -> FramePacket:
    if len(data) <= HEADER_SIZE:
        raise ProtocolError("quadro vazio ou sem cabecalho")
    if len(data) > MAX_FRAME_BYTES:
        raise ProtocolError("quadro grande demais")
    seq, t_ms = HEADER.unpack_from(data, 0)
    if t_ms != t_ms or t_ms in (float("inf"), float("-inf")):  # NaN / inf
        raise ProtocolError("timestamp invalido")
    return FramePacket(seq=seq, t_ms=t_ms, jpeg=bytes(data[HEADER_SIZE:]))


def parse_text(text: str) -> dict:
    try:
        msg = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ProtocolError("json invalido") from exc
    if not isinstance(msg, dict) or not isinstance(msg.get("type"), str):
        raise ProtocolError("mensagem sem campo 'type'")
    return msg


def validate_control(msg: dict) -> str:
    action = msg.get("action")
    if action not in CONTROL_ACTIONS:
        raise ProtocolError(f"acao desconhecida: {action!r}")
    return action


def clamp_number(value: object, lo: float, hi: float) -> float | None:
    """Converte valor numerico vindo da rede para float finito dentro de [lo, hi]."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    v = float(value)
    if v != v or v in (float("inf"), float("-inf")):
        return None
    return max(lo, min(hi, v))
