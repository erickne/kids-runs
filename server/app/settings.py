"""Configuracoes de runtime compartilhadas entre as paginas (ex.: inverter eixo x)."""
from __future__ import annotations

from dataclasses import asdict, dataclass, replace


@dataclass(frozen=True)
class RuntimeSettings:
    flip_x: bool = True       # camera de frente para as criancas: x espelhado
    show_skeleton: bool = True

    def to_dict(self) -> dict:
        d = asdict(self)
        return {"flipX": d["flip_x"], "showSkeleton": d["show_skeleton"]}

    def updated(self, patch: dict) -> "RuntimeSettings":
        mapping = {"flipX": "flip_x", "showSkeleton": "show_skeleton"}
        changes: dict[str, bool] = {}
        for key, value in patch.items():
            if key not in mapping:
                raise ValueError(f"configuracao desconhecida: {key}")
            if not isinstance(value, bool):
                raise ValueError(f"{key} deve ser booleano")
            changes[mapping[key]] = value
        return replace(self, **changes)
