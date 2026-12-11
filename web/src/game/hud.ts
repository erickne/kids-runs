import type { GameController } from '../core/controller';
import type { GameSim, SimEvent } from '../core/sim';
import type { SlotFrame } from '../core/slots';
import { KP, type Person } from '../core/types';
import { SLOT_COLORS, slotColor, slotName } from './palette';

export interface HudStatus {
  readonly connected: boolean;   // recebendo poses recentemente
  readonly fps: number | null;
  readonly demo: boolean;
  readonly soundLocked: boolean;
  readonly muted: boolean;
}

const $ = <T extends HTMLElement>(root: ParentNode, sel: string): T => root.querySelector(sel) as T;

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function hearts(n: number, max = 5): string {
  return '♥'.repeat(Math.max(0, Math.min(n, max))) + '♡'.repeat(Math.max(0, 3 - n));
}

const BONES: readonly (readonly [number, number])[] = [
  [KP.leftShoulder, KP.rightShoulder], [KP.leftShoulder, KP.leftElbow], [KP.leftElbow, KP.leftWrist],
  [KP.rightShoulder, KP.rightElbow], [KP.rightElbow, KP.rightWrist], [KP.leftShoulder, KP.leftHip],
  [KP.rightShoulder, KP.rightHip], [KP.leftHip, KP.rightHip], [KP.leftHip, KP.leftKnee], [KP.leftKnee, KP.leftAnkle],
  [KP.rightHip, KP.rightKnee], [KP.rightKnee, KP.rightAnkle],
];

export class Hud {
  private readonly root: HTMLElement;
  private readonly cache = new Map<string, string>();
  private readonly pip: HTMLCanvasElement;
  private pipOn = true;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: HTMLElement) {
    host.innerHTML = `
      <div class="hud">
        <div class="top">
          <div class="pill conn"><span class="dot"></span><span class="conn-text"></span></div>
          <div class="track" aria-label="Progresso até o castelo">
            <div class="track-fill"></div><div class="track-runner">🏃</div><div class="track-castle">🏰</div>
            <i class="tick" style="left:25%"></i><i class="tick" style="left:50%"></i><i class="tick" style="left:75%"></i>
          </div>
          <div class="pill timer">0:00</div>
        </div>
        <div class="cards"></div>
        <div class="center"><div class="flash"></div></div>
        <div class="lobby sticker">
          <h1>Kids Run <span>🏰</span></h1>
          <p class="sub">Corra até o castelo!</p>
          <ol class="steps">
            <li><b>🙌</b> Levante os <u>dois braços</u> para entrar</li>
            <li><b>🧍</b> Fique parado um instantinho</li>
            <li><b>↔️</b> Mexa para os lados &nbsp; <b>⬆️</b> pule &nbsp; <b>⬇️</b> agache</li>
          </ol>
          <div class="chips"></div>
          <p class="lobby-msg"></p>
        </div>
        <div class="finish sticker">
          <h2>Chegamos ao castelo! 🎉</h2>
          <div class="podium"></div>
          <p class="sub">Nova rodada já já…</p>
        </div>
        <div class="toast"></div>
        <canvas class="pip" width="256" height="144" aria-hidden="true"></canvas>
        <div class="hints"></div>
        <button class="sound-gate sticker" type="button">🔊 Clique ou aperte uma tecla para ligar o som</button>
      </div>`;
    this.root = $(host, '.hud');
    this.pip = $(host, '.pip');
    const chips = $(host, '.chips');
    chips.innerHTML = [0, 1, 2, 3].map((i) => `<div class="chip" data-slot="${i}" style="--c:${SLOT_COLORS[i]}"><b>${i + 1}</b><span></span></div>`).join('');
  }

  private set(key: string, el: Element, text: string): void {
    if (this.cache.get(key) === text) return;
    this.cache.set(key, text);
    el.textContent = text;
  }

  private toggle(el: Element, cls: string, on: boolean): void {
    el.classList.toggle(cls, on);
  }

  togglePip(): boolean { this.pipOn = !this.pipOn; this.pip.style.display = this.pipOn ? 'block' : 'none'; return this.pipOn; }

  toast(text: string, ms = 2200): void {
    const el = $(this.root, '.toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  flash(text: string, ms = 900): void {
    const el = $(this.root, '.flash');
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth; // reinicia a animacao
    el.classList.add('pop');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { el.textContent = ''; el.classList.remove('pop'); }, ms);
  }

  handle(e: SimEvent): void {
    switch (e.type) {
      case 'countdown': this.flash(String(e.value), 950); break;
      case 'start': this.flash('VAI! 🏃', 900); break;
      case 'milestone': this.toast(e.percent === 75 ? '🏰 O castelo está perto!' : `⭐ ${e.percent}% do caminho!`); break;
      case 'turbo': this.flash('TURBO! 🚀', 800); break;
      case 'teamBonus': this.toast('🎉 Bônus do time! +25 para todos'); break;
      case 'multiplier': this.toast(`${slotName(e.slot)}: combo x${e.value}!`, 1200); break;
      case 'down': this.toast(`${slotName(e.slot)} ficou cansado… já volta! 💤`, 2000); break;
      case 'revive': this.toast(`${slotName(e.slot)} voltou! 💪`, 1500); break;
      case 'hit': this.toast(`Ai! ${slotName(e.slot)} bateu 💥`, 900); break;
      default: break;
    }
  }

  update(sim: GameSim, controller: GameController, status: HudStatus): void {
    const phase = sim.phase;
    const r = this.root;
    r.dataset.phase = phase;

    // topo
    const conn = $(r, '.conn');
    const text = status.demo ? 'DEMO (sem câmera)' : status.connected ? `📷 câmera ${status.fps ? Math.round(status.fps) + ' fps' : 'ok'}` : '📷 aguardando celular…';
    this.set('conn', $(r, '.conn-text'), text);
    const dot = $(conn, '.dot');
    dot.className = `dot ${status.demo ? 'warn' : status.connected ? 'ok' : 'bad'}`;
    const p = sim.progress;
    ($(r, '.track-fill')).style.width = `${(p * 100).toFixed(1)}%`;
    ($(r, '.track-runner')).style.left = `${(p * 100).toFixed(1)}%`;
    this.set('time', $(r, '.timer'), formatTime(sim.elapsed));

    // cartoes dos jogadores
    const cards = $(r, '.cards');
    const joined = sim.activePlayers;
    if (this.cache.get('ncards') !== String(joined.map((j) => j.slot))) {
      this.cache.set('ncards', String(joined.map((j) => j.slot)));
      cards.innerHTML = joined.map((j) => `
        <div class="card sticker" data-slot="${j.slot}" style="--c:${slotColor(j.slot)}">
          <div class="who"><b>${j.slot + 1}</b><span>${slotName(j.slot)}</span><em class="mult"></em></div>
          <div class="hearts"></div><div class="score"></div><div class="note"></div>
        </div>`).join('');
    }
    for (const j of joined) {
      const card = $(cards, `.card[data-slot="${j.slot}"]`);
      if (!card) continue;
      const frame: SlotFrame | undefined = controller.frames[j.slot];
      const state = controller.keyboardSlots.has(j.slot) ? 'kb' : frame?.state ?? 'empty';
      this.set(`h${j.slot}`, $(card, '.hearts'), hearts(j.lives));
      this.set(`s${j.slot}`, $(card, '.score'), `${j.score} pts · ${j.coins} 🪙`);
      this.set(`m${j.slot}`, $(card, '.mult'), j.multiplier > 1 ? `x${j.multiplier}` : '');
      let note = '';
      if (j.downT > 0) note = `💤 descansando ${Math.ceil(j.downT)}…`;
      else if (j.starT > 0) note = `⭐ invencível ${Math.ceil(j.starT)}`;
      else if (state === 'calibrating') note = '🧍 fique parado…';
      else if (state === 'ghost' || j.away) note = '👀 volte para a câmera!';
      else if (frame?.gesture.outOfZone) note = '↔️ entre no quadro';
      this.set(`n${j.slot}`, $(card, '.note'), note);
      this.toggle(card, 'away', j.away || state === 'ghost');
      this.toggle(card, 'down', j.downT > 0);
    }

    // lobby
    const showLobby = phase === 'lobby';
    this.toggle($(r, '.lobby'), 'show', showLobby);
    if (showLobby) {
      for (let i = 0; i < 4; i++) {
        const chip = $(r, `.chip[data-slot="${i}"]`);
        const st = controller.keyboardSlots.has(i) ? 'kb' : controller.slots.states[i] ?? 'empty';
        const label = { empty: 'livre', calibrating: 'fique parado…', active: 'pronto! ✅', ghost: 'sumiu…', kb: 'teclado ⌨️' }[st] ?? '';
        this.set(`c${i}`, $(chip, 'span'), label);
        this.toggle(chip, 'on', st !== 'empty');
      }
      let msg = 'Levante os braços para entrar — ou aperte Enter para começar';
      if (sim.joinedCount > 0) {
        const left = Math.max(0, Math.ceil(sim.cfg.autoStartSec - sim.lobbyTimer));
        msg = controller.slots.states.includes('calibrating') ? 'Aguardando todo mundo ficar pronto…' : `Começando em ${left}s — mais alguém? Levante os braços!`;
      }
      this.set('lobbymsg', $(r, '.lobby-msg'), msg);
    }

    // fim de rodada
    const showFinish = phase === 'finished';
    this.toggle($(r, '.finish'), 'show', showFinish);
    if (showFinish && this.cache.get('rank') !== JSON.stringify(sim.ranking)) {
      this.cache.set('rank', JSON.stringify(sim.ranking));
      const medals = ['🥇', '🥈', '🥉', '🏅'];
      $(r, '.podium').innerHTML = sim.ranking.map((e) => `
        <div class="place" style="--c:${slotColor(e.slot)}">
          <span class="medal">${medals[e.place - 1] ?? '🏅'}</span><b>${slotName(e.slot)}</b>
          <span>${e.score} pts</span><small>${e.coins} 🪙 · ${hearts(e.lives)}${e.perfect ? ' · ✨ perfeito' : ''}</small>
        </div>`).join('');
    }

    // som e dicas
    this.toggle($(r, '.sound-gate'), 'show', status.soundLocked);
    this.set('hints', $(r, '.hints'), `F tela cheia · M ${status.muted ? '🔇' : '🔊'} · Enter iniciar · R reiniciar · L novo grupo · P espelho`);
  }

  /** Mini "espelho": esqueletos coloridos por jogador, para as criancas se verem. */
  drawPip(people: readonly Person[], frames: readonly SlotFrame[], flipX: boolean): void {
    if (!this.pipOn) return;
    const g = this.pip.getContext('2d');
    if (!g) return;
    const { width: w, height: h } = this.pip;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(43,33,64,.55)';
    g.fillRect(0, 0, w, h);
    const slotOf = new Map<number, number>();
    frames.forEach((f) => { if (f && f.trackerId !== null) slotOf.set(f.trackerId, f.slot); });
    g.lineWidth = 4; g.lineCap = 'round';
    for (const p of people) {
      const slot = slotOf.get(p.id);
      g.strokeStyle = slot === undefined ? 'rgba(255,255,255,.35)' : slotColor(slot);
      const X = (x: number) => (flipX ? 1 - x : x) * w;
      for (const [a, b] of BONES) {
        const A = p.kp[a]; const B = p.kp[b];
        if (!A || !B || A[2] < 0.3 || B[2] < 0.3) continue;
        g.beginPath(); g.moveTo(X(A[0]), A[1] * h); g.lineTo(X(B[0]), B[1] * h); g.stroke();
      }
      const nose = p.kp[KP.nose];
      if (nose && nose[2] > 0.3) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(X(nose[0]), nose[1] * h, 7, 0, Math.PI * 2); g.fill(); }
    }
  }
}
