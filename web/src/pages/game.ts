import '../shared/style.css';
import '../game/hud.css';
import { GameController } from '../core/controller';
import { DIFFICULTY_LABELS, cycleDifficulty, pickDifficulty, resolveBossesEnabled, resolveInitialDifficulty, simConfigFor, storeBosses, storeDifficulty, type DifficultyId } from '../core/difficulty';
import type { Person } from '../core/types';
import { syntheticPeople } from '../core/synthetic';
import { GameAudio } from '../game/audio';
import { Hud } from '../game/hud';
import { WorldView } from '../game/scene';
import { WORLD_LABELS, type WorldId } from '../game/worlds/ids';
import { cycleWorld, pickWorld, resolveInitialWorld, storeWorld } from '../game/worlds/selection';
import { ReconnectingSocket, parseServerMessage } from '../shared/net';

const params = new URLSearchParams(location.search);
const demo = params.has('demo');
/** localStorage pode lancar (modo privado/bloqueado): tratamos como ausente. */
function safeStorage(): Storage | null { try { return window.localStorage; } catch { return null; } }

let currentDifficulty: DifficultyId = resolveInitialDifficulty(location.search, safeStorage());
let bossesOn = resolveBossesEnabled(location.search, safeStorage());
const controller = new GameController({
  keyboard: params.get('kb') !== '0', seed: Number(params.get('seed')) || undefined, sim: simConfigFor(currentDifficulty, { bosses: bossesOn }),
});
const audio = new GameAudio();
const world = new WorldView(document.getElementById('scene') as HTMLCanvasElement);
const hud = new Hud(document.getElementById('hud') as HTMLElement);

let currentWorld: WorldId = resolveInitialWorld(location.search, safeStorage());

/** Aplica o mundo na cena 3D, na musica e no HUD. A musica pode nao ter setWorld ainda (outro agente). */
function applyWorld(id: WorldId): void {
  currentWorld = id;
  world.setWorld(id);
  (audio as unknown as { setWorld?: (w: WorldId) => void }).setWorld?.(id);
  hud.setWorld(id);
}

/** Troca de mundo iniciada pelo usuario (tecla N ou clique): so no lobby; persiste e avisa. */
function changeWorld(id: WorldId | null): void {
  if (!id) return;
  applyWorld(id);
  storeWorld(safeStorage(), id);
  const w = WORLD_LABELS[id];
  hud.toast(`${w.emoji} ${w.name}`, 1800);
}
/** Troca a dificuldade (so no lobby): refaz a pista com vidas e velocidade do novo nivel. */
function changeDifficulty(id: DifficultyId | null): void {
  if (!id || !controller.sim.applyDifficulty(simConfigFor(id, { bosses: bossesOn }))) return;
  currentDifficulty = id;
  hud.setDifficulty(id);
  storeDifficulty(safeStorage(), id);
  const d = DIFFICULTY_LABELS[id];
  hud.toast(`${d.emoji} ${d.name}`, 1800);
}
/** Liga/desliga os encontros com chefes (so no lobby): refaz a pista e guarda a escolha. */
function toggleBosses(): void {
  if (!controller.sim.applyDifficulty(simConfigFor(currentDifficulty, { bosses: !bossesOn }))) return;
  bossesOn = !bossesOn;
  hud.setBosses(bossesOn);
  storeBosses(safeStorage(), bossesOn);
  hud.toast(bossesOn ? '👹 Chefes ligados' : '🚫 Chefes desligados', 1800);
}
hud.onBossesToggle = toggleBosses;
hud.setBosses(bossesOn);
hud.onDifficultyPick = (id) => changeDifficulty(pickDifficulty(currentDifficulty, id, controller.sim.phase));
hud.setDifficulty(currentDifficulty);
hud.onWorldPick = (id) => changeWorld(pickWorld(currentWorld, id, controller.sim.phase));
applyWorld(currentWorld);

let flipX = true;
let people: readonly Person[] = [];
let lastPoseAt = -10;
let camFps: number | null = null;
let poseCount = 0;
let poseFps: number | null = null;
let fpsWindowStart = performance.now() / 1000;
const pendingEvents: Parameters<typeof hud.handle>[0][] = [];
let sourceNow: string | null = null;
let sourceNote: string | null = null;
let sourceNoteUntil = 0;

if (!demo) {
  const socket = new ReconnectingSocket('/ws/view', {
    onText: (text) => {
      const m = parseServerMessage(text);
      if (!m) return;
      if (m.type === 'poses') { people = m.people; controller.onPoses(m.people); lastPoseAt = performance.now() / 1000; poseCount++; }
      else if (m.type === 'settings') { flipX = m.flipX; controller.setFlip(m.flipX); }
      else if (m.type === 'control') pendingEvents.push(...controller.control(m.action));
      else if (m.type === 'stats') camFps = m.fps;
      else if (m.type === 'source') sourceNow = m.source;
    },
  });
  socket.connect();
}

function handleAll(events: typeof pendingEvents): void {
  for (const e of events) {
    audio.handle(e);
    world.onEvent(e, controller.sim);
    hud.handle(e);
    if (e.type === 'countdown' || e.type === 'start') audio.startMusic();
    if (e.type === 'finish' || e.type === 'lobby') audio.stopMusic();
  }
}

// ?ff=SEGUNDOS (so no demo): avanca a simulacao em tempo virtual antes do primeiro quadro (screenshots/testes)
const ff = Number(params.get('ff')) || 0;
if (demo && ff > 0) {
  for (let t = 0; t < ff; t += 1 / 30) {
    controller.onPoses(syntheticPeople(t));
    for (const e of controller.update(t, 1 / 30)) world.onEvent(e, controller.sim);
  }
}

let last = performance.now() / 1000;
function frame(): void {
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, now - last);
  last = now;

  if (demo) { people = syntheticPeople(now); controller.onPoses(people); lastPoseAt = now; }
  if (now - fpsWindowStart >= 1) { poseFps = poseCount / (now - fpsWindowStart); poseCount = 0; fpsWindowStart = now; }

  const events = [...pendingEvents.splice(0), ...controller.update(now, dt)];
  handleAll(events);
  audio.setIntensity(controller.sim.progress);

  world.render(controller.sim, controller.frames, flipX, now, dt);
  hud.update(controller.sim, controller, {
    connected: now - lastPoseAt < 2, fps: camFps ?? poseFps, demo, soundLocked: !audio.unlocked, muted: audio.muted,
    source: sourceNow, sourceNote: now < sourceNoteUntil ? sourceNote : null,
  });
  hud.drawPip(people, controller.frames, flipX);
  requestAnimationFrame(frame);
}

function onResize(): void { world.resize(); }
window.addEventListener('resize', onResize);
onResize();

/** Inverte direita/esquerda (camera traseira ou celular girado): vale para todas as paginas via servidor. */
async function invertMirror(): Promise<void> {
  if (demo) return;
  try {
    await fetch('/api/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ flipX: !flipX }) });
  } catch { /* sem servidor: mantem o espelhamento atual */ }
}

/** Alterna a fonte de poses (celular <-> webcam do notebook) no servidor, sem reiniciar. */
async function setSource(target: 'camera' | 'webcam'): Promise<void> {
  if (demo || target === sourceNow) return;
  const note = (msg: string): void => { sourceNote = msg; sourceNoteUntil = performance.now() / 1000 + 4; };
  note(target === 'webcam' ? '💻 abrindo a webcam…' : '📷 voltando ao celular…');
  try {
    const res = await fetch('/api/source', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: target }) });
    const body = (await res.json()) as { source?: string; detail?: string };
    if (res.ok && body.source) { sourceNow = body.source; sourceNoteUntil = 0; } else note(`⚠ ${String(body.detail ?? 'não foi possível trocar').slice(0, 70)}`);
  } catch { note('⚠ servidor indisponível'); }
}

if (!demo) {
  fetch('/api/source').then((r) => r.json()).then((b: { source?: string }) => { if (typeof b.source === 'string') sourceNow = b.source; }).catch(() => undefined);
}

const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);
window.addEventListener('keydown', (ev) => {
  audio.unlock();
  if (ev.code === 'KeyF') { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); return; }
  if (ev.code === 'KeyM') { audio.toggleMute(); return; }
  if (ev.code === 'KeyP') { hud.togglePip(); return; }
  if (ev.code === 'KeyX') { void invertMirror(); return; }
  if (ev.code === 'KeyN') { if (!ev.repeat) changeWorld(cycleWorld(currentWorld, controller.sim.phase)); return; }
  if (ev.code === 'KeyE') { if (!ev.repeat) toggleBosses(); return; }
  if (ev.code === 'KeyB') { if (!ev.repeat) changeDifficulty(cycleDifficulty(currentDifficulty, controller.sim.phase)); return; }
  if (ev.code === 'KeyC') { void setSource(sourceNow === 'webcam' ? 'camera' : 'webcam'); return; }
  if (ev.code === 'Enter') { pendingEvents.push(...controller.control(controller.sim.phase === 'finished' ? 'restart' : 'start')); return; }
  if (ev.code === 'KeyR') { pendingEvents.push(...controller.control('restart')); return; }
  if (ev.code === 'KeyL') { pendingEvents.push(...controller.control('lobby')); return; }
  if (controller.keyboard.keyDown(ev.code, ev.repeat) || GAME_KEYS.has(ev.code)) ev.preventDefault();
});
window.addEventListener('keyup', (ev) => controller.keyboard.keyUp(ev.code));
window.addEventListener('blur', () => controller.keyboard.releaseAll());
window.addEventListener('pointerdown', () => audio.unlock());

// gancho para testes automatizados / depuracao no console
(window as unknown as { __kidsrun: unknown }).__kidsrun = { controller, world, audio };
requestAnimationFrame(frame);
