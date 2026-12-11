# Handoff — Kids Run (construído no Amber, para continuar no notebook Linux com NVIDIA A2000)

## Estado
Aplicação completa e testada no Amber (sem GPU). **Não validado em hardware real** — é o que falta fazer no notebook.
Testes: servidor 94 (`cd server && .venv/bin/pytest`), web 152 (`cd web && npm test && npm run typecheck`).
Já verificado: YOLO11-pose real na CPU (4 pessoas, IDs estáveis, ~45 ms), e2e câmera→YOLO→tela (p50 64 ms loopback), página `/camera` em Chromium com webcam falsa (27 fps), áudio liga e dispara todos os efeitos sem erro, prints de lobby/corrida/castelo/ranking.

## Subir no notebook
```bash
git clone https://github.com/erickne/kids-runs.git && cd kids-runs
cd web && npm install && npm run build && cd ..
cd server && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121   # CUDA antes do ultralytics
.venv/bin/pip install -r requirements-ml.txt
.venv/bin/python -m app.run --engine yolo --device auto --host 0.0.0.0 --dist ../web/dist
tailscale serve --bg --https=443 http://127.0.0.1:8000     # HTTPS é obrigatório p/ câmera do celular
```
Pesos `yolo11n-pose.pt` baixam sozinhos na 1ª execução (não versionados). Sem GPU/câmera: `--demo` e abra `/game?demo=1` (teclado: setas, WASD, IJKL, numérico).

## Checklist a validar no local
Ver o final do `README.md` (inferência < 30 ms, câmera ≥ 20 fps / RTT < 150 ms, gestos, 4 crianças a 2,5–3,5 m, som na TV via HDMI, Samsung como plano B).

## Mapa do código
- `server/app/`: `main.py` (rotas, WS), `camera.py` (pipeline, descarta quadros velhos), `hub.py`, `security.py` (só LAN/Tailnet), `engines/` (yolo, synthetic), `sources.py` (demo/vídeo).
- `web/src/core/`: núcleo puro e testável — `gestures.ts` (calibração, pulo >12% torso, agachar >20%), `slots.ts` (entrar com braços erguidos, fantasma 3 s, máx 4), `track.ts`, `sim.ts` (mecânicas), `controller.ts`.
- `web/src/game/`: Three.js (`scene.ts`, `puppet.ts`), HUD, áudio procedural (WebAudio). `web/src/pages/`: game/camera/debug/home.
- Auxiliares: `?demo=1`, `?ff=SEGUNDOS` (avança a simulação, p/ screenshots), `camera?auto=1`; `server/tests/e2e_latency.py`, `cdp_camera_check.py`, `cdp_audio_check.py` (checagens manuais).

## Decisões
Passos do jogo: faixa compartilhada contínua, personagens se atravessam, vidas individuais, ~90 s até o castelo. Assets e sons são procedurais (sem arquivos externos). Privacidade: quadros nunca vão a disco. ultralytics é AGPL (uso pessoal).

## Próximos passos sugeridos
Ajustar limiares em `DEFAULT_GESTURES` após testar com crianças; calibrar dificuldade (`DEFAULT_TRACK`/`DEFAULT_SIM`); avaliar modelo maior (`yolo11s-pose`) se a GPU permitir.
