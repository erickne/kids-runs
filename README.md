# Kids Run 🏰

Jogo de corrida para TV controlado pelo corpo: até 4 crianças em frente a uma câmera (celular), desviando, pulando e agachando até o castelo.

## Arquitetura
- `server/` — FastAPI + (opcional) YOLO11-pose/ByteTrack. Recebe JPEGs por WebSocket (`/ws/camera`), devolve poses (`/ws/view`). Quadros só em memória; só aceita IPs de rede local/Tailscale.
- `web/` — Vite + TS + Three.js. Páginas: `/` início, `/game` (TV), `/camera` (celular), `/debug`.

## Rodar sem câmera (demo)
```bash
cd web && npm install && npm run build
cd ../server && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m app.run --demo --dist ../web/dist --port 8000
# abra http://127.0.0.1:8000/game?demo=1  (teclado: setas, WASD, IJKL, numérico)
```

## Com câmera real (notebook com NVIDIA, Linux)
```bash
cd server && .venv/bin/pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121
.venv/bin/pip install -r requirements-ml.txt
.venv/bin/python -m app.run --engine yolo --device auto --host 0.0.0.0 --dist ../web/dist
tailscale serve --bg --https=443 http://127.0.0.1:8000   # HTTPS é obrigatório para a câmera do celular
```
### Duas fontes de câmera (coexistem)
- **Celular (padrão, `--source camera`)**: o celular captura e envia JPEG por `/ws/camera` (comando acima).
- **Webcam do notebook (opcional, `--source webcam`)**: o servidor lê a webcam direto (OpenCV/V4L2, MJPG, só o quadro mais recente) e infere no array, sem rede nem JPEG; menor latência. `/ws/camera` continua aceitando o celular, e o `cap_ms` em cada mensagem `poses` mede captura→publicação.
```bash
cd server && .venv/bin/python -m app.run --engine yolo --device auto --source webcam --webcam-index 0 \
  --host 0.0.0.0 --port 8001 --dist ../web/dist     # opcionais: --webcam-size 640x480 --webcam-fps 30
```
Alguns `/dev/videoN` são IR/metadados: se a imagem sair preta/cinza, troque `--webcam-index` (neste notebook o 0 é a RGB). Se não abrir, o erro lista os `/dev/video*`; verifique se outro processo usa a câmera (`fuser -v /dev/video*`) e se o usuário está no grupo `video`. `/api/health` mostra `source` e `webcam.index`.

Celular: abra `https://<máquina>.ts.net/camera`, paisagem. TV/notebook: `/game`, tecla `F` tela cheia.
Jogo: levantar os dois braços entra; ficar parado calibra; lados = mover, pular, agachar.

## Testes
`cd server && .venv/bin/pytest` · `cd web && npm test && npm run typecheck`

## Não validado ainda
Latência real, desempenho na A2000, câmera/crianças reais, navegador da Samsung, execução real do YOLO (só testado com engine sintético e fakes). Visuais e sons são procedurais (Three.js/WebAudio), sem assets externos. Licença: ultralytics é AGPL (uso pessoal).

## Checklist de validação no local (só dá para fazer com o hardware real)
1. Notebook: `--engine yolo --device auto` mostra `cuda`/GPU em `/api/health`; `/debug` mostra `inferência` < 30 ms.
2. Celular em `https://<máquina>.ts.net/camera` (paisagem): `fps` ≥ 20 e `ida e volta` < 150 ms.
3. `/debug` com 1 criança: braços para cima = "🙌 sim"; pulo e agachar aparecem como postura; se os lados estiverem invertidos, desmarque "Inverter eixo X".
4. `/game` na TV (HDMI): apertar uma tecla liga o som; testar M (mudo) e F (tela cheia).
5. 4 crianças a 2,5–3,5 m: todas entram levantando os braços, sem trocar de cor ao se cruzarem.
6. Samsung TV (plano B): abrir `/game`; se não renderizar, usar HDMI.
Ajustes de sensibilidade: `web/src/core/gestures.ts` (`DEFAULT_GESTURES`).
