"""CLI: python -m app.run [--demo | --engine yolo|synthetic|none] [--source camera|synthetic|video|webcam]"""
from __future__ import annotations

import argparse
import logging
from pathlib import Path

import uvicorn

from .engines import create_engine
from .main import DEFAULT_DIST, AppConfig, create_app


def parse_size(text: str) -> tuple[int, int]:
    try:
        w, h = (int(v) for v in text.lower().split("x"))
        if w < 1 or h < 1:
            raise ValueError
    except ValueError:
        raise argparse.ArgumentTypeError(f"tamanho invalido {text!r}; use LARGURAxALTURA, ex. 640x480") from None
    return w, h


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="kids-run", description="Servidor do Kids Run")
    p.add_argument("--demo", action="store_true", help="engine e fonte sinteticas (sem camera, sem GPU)")
    p.add_argument("--engine", choices=["yolo", "synthetic", "none"], default="yolo")
    p.add_argument("--source", choices=["camera", "synthetic", "video", "webcam"], default="camera",
                   help="camera = celular via /ws/camera (padrao); webcam = webcam do notebook lida pelo servidor "
                        "(menor latencia; /ws/camera continua aceitando o celular); synthetic; video")
    p.add_argument("--video", help="arquivo de video para --source video (replay)")
    p.add_argument("--webcam-index", type=int, default=0, help="indice /dev/videoN para --source webcam")
    p.add_argument("--webcam-size", type=parse_size, default=(640, 480), metavar="LxA", help="ex.: 640x480")
    p.add_argument("--webcam-fps", type=int, default=30)
    p.add_argument("--model", default="yolo11n-pose.pt")
    p.add_argument("--device", default="auto", help="auto | cpu | 0 (GPU CUDA)")
    p.add_argument("--imgsz", type=int, default=640)
    p.add_argument("--conf", type=float, default=0.35)
    p.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 para aceitar a rede local")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--dist", type=Path, default=DEFAULT_DIST)
    p.add_argument("--allow-any", action="store_true", help="desliga o filtro de rede (NAO recomendado)")
    return p


def config_from_args(args: argparse.Namespace) -> AppConfig:
    engine_name, source = args.engine, args.source
    if args.demo:
        engine_name, source = "synthetic", "synthetic"
    if source == "video" and not args.video:
        raise SystemExit("--source video exige --video ARQUIVO")
    if source == "webcam" and engine_name == "none":
        raise SystemExit("--source webcam exige --engine yolo (ou synthetic)")
    engine = create_engine(engine_name, **(
        {"model": args.model, "device": args.device, "imgsz": args.imgsz, "conf": args.conf}
        if engine_name == "yolo" else {}
    ))
    return AppConfig(engine=engine, source=source, video_path=args.video, web_dist=args.dist, allow_any=args.allow_any,
                     webcam_index=args.webcam_index, webcam_size=args.webcam_size, webcam_fps=args.webcam_fps)


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    uvicorn.run(create_app(config_from_args(args)), host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
