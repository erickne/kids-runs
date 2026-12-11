import '../shared/style.css';
import './debug.css';
import { GestureTracker } from '../core/gestures';
import { armsRaised, bodyX, hipCenter } from '../core/skeleton';
import { KP, type Person, type PosesMessage } from '../core/types';
import { ReconnectingSocket, parseServerMessage } from '../shared/net';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const g = canvas.getContext('2d') as CanvasRenderingContext2D;
const COLORS = ['#ff5d73', '#3da5ff', '#ffc933', '#4cd97b', '#c77dff', '#ff9f43'];
const BONES: readonly (readonly [number, number])[] = [
  [KP.leftShoulder, KP.rightShoulder], [KP.leftShoulder, KP.leftElbow], [KP.leftElbow, KP.leftWrist],
  [KP.rightShoulder, KP.rightElbow], [KP.rightElbow, KP.rightWrist], [KP.leftShoulder, KP.leftHip],
  [KP.rightShoulder, KP.rightHip], [KP.leftHip, KP.rightHip], [KP.leftHip, KP.leftKnee], [KP.leftKnee, KP.leftAnkle],
  [KP.rightHip, KP.rightKnee], [KP.rightKnee, KP.rightAnkle], [KP.nose, KP.leftEye], [KP.nose, KP.rightEye],
];

let frameBitmap: ImageBitmap | null = null;
let last: PosesMessage | null = null;
let flipX = true;
let showSkel = true;
let showVideo = true;
let count = 0;
let windowStart = performance.now();
let camFps: number | null = null;
let camRtt: number | null = null;
const trackers = new Map<number, { t: GestureTracker; seen: number; out: ReturnType<GestureTracker['update']> | null }>();

const socket = new ReconnectingSocket('/ws/view?video=1', {
  onBinary: (buf) => {
    createImageBitmap(new Blob([buf], { type: 'image/jpeg' })).then((bm) => { frameBitmap?.close(); frameBitmap = bm; }).catch(() => undefined);
  },
  onText: (text) => {
    const m = parseServerMessage(text);
    if (!m) return;
    if (m.type === 'poses') { last = m; count++; updateTrackers(m.people); }
    else if (m.type === 'settings') {
      flipX = m.flipX; showSkel = m.showSkeleton;
      ($('t-flip') as HTMLInputElement).checked = m.flipX;
      ($('t-skel') as HTMLInputElement).checked = m.showSkeleton;
      for (const tr of trackers.values()) tr.t.setFlip(m.flipX);
    } else if (m.type === 'stats') { camFps = m.fps; camRtt = m.rtt; }
  },
});
socket.connect();

function updateTrackers(people: readonly Person[]): void {
  const now = performance.now();
  for (const p of people) {
    let tr = trackers.get(p.id);
    if (!tr) {
      tr = { t: new GestureTracker({ flipX }), seen: now, out: null };
      tr.t.beginCalibration();
      trackers.set(p.id, tr);
    }
    tr.seen = now;
    tr.out = tr.t.update(p, 1 / 30);
  }
  for (const [id, tr] of trackers) if (now - tr.seen > 3000) trackers.delete(id);
}

function draw(): void {
  const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#1d1830'; g.fillRect(0, 0, w, h);
  $('empty').hidden = last !== null;
  if (showVideo && frameBitmap) g.drawImage(frameBitmap, 0, 0, w, h);
  if (showSkel && last) {
    for (const p of last.people) {
      const col = COLORS[p.id % COLORS.length] as string;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 4; g.lineCap = 'round';
      for (const [a, b] of BONES) {
        const A = p.kp[a]; const B = p.kp[b];
        if (!A || !B || A[2] < 0.3 || B[2] < 0.3) continue;
        g.beginPath(); g.moveTo(A[0] * w, A[1] * h); g.lineTo(B[0] * w, B[1] * h); g.stroke();
      }
      for (const k of p.kp) if (k[2] >= 0.3) { g.beginPath(); g.arc(k[0] * w, k[1] * h, 4, 0, Math.PI * 2); g.fill(); }
      const [x1, y1, x2, y2] = p.box;
      g.lineWidth = 2; g.setLineDash([8, 6]); g.strokeRect(x1 * w, y1 * h, (x2 - x1) * w, (y2 - y1) * h); g.setLineDash([]);
      g.font = '800 22px system-ui'; g.fillStyle = col; g.fillText(`#${p.id}`, x1 * w + 4, Math.max(24, y1 * h - 6));
    }
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

setInterval(() => {
  const now = performance.now();
  $('m-fps').textContent = (count / ((now - windowStart) / 1000)).toFixed(1);
  count = 0; windowStart = now;
  $('m-infer').textContent = last ? `${last.infer_ms.toFixed(0)} ms` : '—';
  $('m-drop').textContent = last ? String(last.dropped) : '—';
  $('m-cam').textContent = camFps === null ? '—' : `${camFps.toFixed(0)} fps`;
  $('m-rtt').textContent = camRtt === null ? '—' : `${Math.round(camRtt)} ms`;
  $('m-people').textContent = String(last?.people.length ?? 0);
  const tbody = document.querySelector('#people-table tbody') as HTMLElement;
  tbody.innerHTML = (last?.people ?? []).map((p) => {
    const o = trackers.get(p.id)?.out;
    const hip = hipCenter(p);
    const posture = !o ? '—' : !o.calibrated ? 'calibrando…' : o.posture === 'jump' ? '⬆️ pulo' : o.posture === 'crouch' ? '⬇️ agachado' : 'em pé';
    return `<tr><td>#${p.id}</td><td>${bodyX(p).toFixed(2)}</td><td>${hip ? hip.y.toFixed(2) : '—'}${o?.calibrated ? ` (${o.relHip >= 0 ? '+' : ''}${o.relHip.toFixed(2)})` : ''}</td><td class="${armsRaised(p) ? 'ok' : ''}">${armsRaised(p) ? '🙌 sim' : 'não'}</td><td class="${o?.posture !== 'stand' ? 'warn' : ''}">${posture}</td></tr>`;
  }).join('');
}, 500);

const patch = (p: Record<string, boolean>) => socket.sendJson({ type: 'settings', patch: p });
$('t-flip').addEventListener('change', (e) => patch({ flipX: (e.target as HTMLInputElement).checked }));
$('t-skel').addEventListener('change', (e) => patch({ showSkeleton: (e.target as HTMLInputElement).checked }));
$('t-video').addEventListener('change', (e) => { showVideo = (e.target as HTMLInputElement).checked; });
$('recal').addEventListener('click', () => { for (const tr of trackers.values()) tr.t.beginCalibration(); });
document.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => b.addEventListener('click', () => socket.sendJson({ type: 'control', action: b.dataset.act })));
