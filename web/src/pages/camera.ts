import '../shared/style.css';
import './camera.css';
import { ReconnectingSocket, encodeFrame } from '../shared/net';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const msg = $('msg');
const rotate = $('rotate');

const TARGET_W = 640;
const MAX_IN_FLIGHT = 2;
const STALE_MS = 1500;

let stream: MediaStream | null = null;
let facing: 'environment' | 'user' = 'environment';
let seq = 0;
let fps = 24;
let rtt: number | null = null;
let sentInWindow = 0;
let windowStart = performance.now();
let shownFps = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let wakeLock: WakeLockSentinel | null = null;
const inFlight = new Map<number, number>();
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;

const socket = new ReconnectingSocket('/ws/camera', {
  onOpen: () => setLink(true),
  onClose: () => { setLink(false); inFlight.clear(); },
  onText: (text) => {
    const m = JSON.parse(text) as { type: string; seq?: number; people?: number; message?: string; error?: string };
    if (m.type === 'ack' && typeof m.seq === 'number') {
      const sent = inFlight.get(m.seq);
      if (sent !== undefined) rtt = rtt === null ? performance.now() - sent : rtt * 0.8 + (performance.now() - sent) * 0.2;
      for (const k of [...inFlight.keys()]) if (k <= m.seq) inFlight.delete(k); // quadros antigos descartados pelo servidor
      if (typeof m.people === 'number') { $('people').textContent = `👥 ${m.people}`; $('people').classList.toggle('warn', m.people === 0); }
    } else if (m.type === 'error') showMsg(`⚠️ ${m.message ?? 'erro'}`, 2500);
  },
});
socket.connect();

function setLink(ok: boolean): void {
  $('link-dot').className = `dot ${ok ? 'ok' : 'bad'}`;
  $('link-text').textContent = ok ? 'servidor ok' : 'sem servidor…';
}

function showMsg(html: string, ms = 0): void {
  msg.innerHTML = html;
  msg.hidden = false;
  if (ms) setTimeout(() => { msg.hidden = true; }, ms);
}

function checkOrientation(): void {
  document.body.classList.toggle('live', stream !== null);
  rotate.hidden = !stream || window.innerWidth >= window.innerHeight; }
window.addEventListener('resize', checkOrientation);

async function startCamera(): Promise<void> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showMsg(`🔒 O navegador só libera a câmera em <b>HTTPS</b>.<br>No Amber/notebook rode:<br><code>tailscale serve --bg --https=443 http://127.0.0.1:8000</code><br>e abra o endereço <b>https://…ts.net/camera</b>.`);
    return;
  }
  stop();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
  } catch (err) {
    showMsg(`📷 Não consegui abrir a câmera: ${(err as Error).name}. Verifique a permissão do navegador.`);
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  msg.hidden = true;
  ($('btn-flip') as HTMLButtonElement).disabled = false;
  $('btn-camera').textContent = '⏹ Parar câmera';
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ }
  try { await document.documentElement.requestFullscreen(); await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* opcional */ }
  checkOrientation();
  loop();
}

function stop(): void {
  clearTimeout(timer);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  void wakeLock?.release().catch(() => undefined);
  wakeLock = null;
  $('btn-camera').textContent = '📷 Ligar câmera';
  ($('btn-flip') as HTMLButtonElement).disabled = true;
  checkOrientation();
}

async function capture(): Promise<void> {
  if (!stream || video.videoWidth === 0 || !socket.isOpen) return;
  const now = performance.now();
  for (const [k, t] of inFlight) if (now - t > STALE_MS) inFlight.delete(k);
  if (inFlight.size >= MAX_IN_FLIGHT || socket.bufferedAmount > 400_000) return;

  const w = Math.min(TARGET_W, video.videoWidth);
  const h = Math.round((video.videoHeight * w) / video.videoWidth);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.drawImage(video, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.7));
  if (!blob) return;
  const buf = await blob.arrayBuffer();
  const id = seq++;
  if (socket.send(encodeFrame(id, Date.now(), buf))) { inFlight.set(id, performance.now()); sentInWindow++; }
}

function loop(): void {
  void capture().finally(() => {
    if (!stream) return;
    // adapta a taxa: rede/servidor lentos => menos quadros (melhor latencia que fila)
    if (rtt !== null) fps = rtt > 220 ? Math.max(10, fps - 1) : Math.min(30, fps + 0.25);
    timer = setTimeout(loop, 1000 / fps);
  });
}

setInterval(() => {
  const now = performance.now();
  shownFps = sentInWindow / ((now - windowStart) / 1000);
  sentInWindow = 0;
  windowStart = now;
  $('stats').textContent = `${shownFps.toFixed(0)} fps · ${rtt === null ? '—' : Math.round(rtt)} ms`;
  $('stats').classList.toggle('warn', stream !== null && (shownFps < 12 || (rtt !== null && rtt > 250)));
  if (stream) socket.sendJson({ type: 'stats', fps: shownFps, rtt });
}, 1000);

$('btn-camera').addEventListener('click', () => { if (stream) stop(); else void startCamera(); });
$('btn-flip').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; void startCamera(); });
for (const [id, action] of [['btn-start', 'start'], ['btn-restart', 'restart'], ['btn-lobby', 'lobby']] as const) {
  $(id).addEventListener('click', () => { socket.sendJson({ type: 'control', action }); navigator.vibrate?.(30); });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && stream) void navigator.wakeLock?.request('screen').then((w) => { wakeLock = w; }).catch(() => undefined); });

// ?auto=1: liga a camera sem clique (testes automatizados com camera falsa)
if (new URLSearchParams(location.search).has('auto')) void startCamera();
