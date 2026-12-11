import type { GameController } from '../core/controller';
import type { GameSim, SimEvent } from '../core/sim';
import type { SlotFrame } from '../core/slots';
import { KP, type Person } from '../core/types';
import { SLOT_COLORS, slotColor, slotName } from './palette';
import { idsOf, type MoveId } from '../core/moves';
import { DEFAULT_DIFFICULTY, DIFFICULTY_IDS, DIFFICULTY_LABELS, type DifficultyId } from '../core/difficulty';
import { DEFAULT_WORLD, WORLD_IDS, WORLD_LABELS, type WorldId } from './worlds/ids';

export interface HudStatus {
  readonly connected: boolean;   // recebendo poses recentemente
  readonly fps: number | null;
  readonly demo: boolean;
  readonly soundLocked: boolean;
  readonly muted: boolean;
  /** fonte de poses ativa ('camera' = celular, 'webcam' = notebook); null = desconhecida */
  readonly source?: string | null;
  /** aviso curto da ultima troca de fonte (ex.: erro ao abrir a webcam) */
  readonly sourceNote?: string | null;
}

/** Icone de cada movimento (L/R = lado do espelho na TV). */
const MOVE_ICON: Record<MoveId, string> = {
  armL: '🤚<small>ESQ</small>', armR: '🤚<small>DIR</small>', legL: '🦵<small>ESQ</small>', legR: '🦵<small>DIR</small>',
};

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

interface CardRefs {
  readonly slotEl: HTMLElement;
  readonly card: HTMLElement;
  readonly hearts: HTMLElement;
  readonly score: HTMLElement;
  readonly scoreNum: HTMLElement;
  readonly coins: HTMLElement;
  readonly mult: HTMLElement;
  readonly note: HTMLElement;
  prevScore: number;
  prevLives: number;
}

const LOGO = 'KIDS RUN';
const LOGO_ROT = [-4, 3, -2, 4, 0, -3, 2, -4];

const logoHtml = (): string => {
  let n = 0;
  const letters = [...LOGO].map((ch, i) => {
    if (ch === ' ') return '<i class="gap"></i>';
    const color = SLOT_COLORS[n % SLOT_COLORS.length];
    return `<i style="--lc:${color};--r:${LOGO_ROT[i] ?? 0}deg;--n:${n++}">${ch}</i>`;
  });
  return `<div class="logo" aria-label="Kids Run">${letters.join('')}<i class="castle" style="--r:0deg;--n:9">🏰</i></div>`;
};

const confettiHtml = (): string => Array.from({ length: 28 }, (_, i) => {
  const k = SLOT_COLORS[i % SLOT_COLORS.length];
  const x = ((i * 37) % 100);
  return `<i style="--x:${x}%;--k:${k};--t:${(3.2 + (i % 5) * 0.6).toFixed(1)}s;--w:${(-(i % 7) * 0.7).toFixed(1)}s"></i>`;
}).join('');

const heartsHtml = (lives: number, max: number): string => {
  const total = Math.max(3, Math.min(max, Math.max(lives, 0)));
  return Array.from({ length: total }, (_, i) => `<i class="${i < lives ? 'on' : 'off'}">♥</i>`).join('');
};

export class Hud {
  private readonly root: HTMLElement;
  private readonly cache = new Map<string, string>();
  private readonly pipBox: HTMLElement;
  private readonly pip: HTMLCanvasElement;
  private readonly cardsEl: HTMLElement;
  private readonly cards = new Map<number, CardRefs>();
  private readonly timers = new Map<Element, ReturnType<typeof setTimeout>>();
  private pipOn = true;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  /** chamado quando alguem clica/toca em um cartao de mundo (quem decide se a troca vale e a fase) */
  onWorldPick: ((id: WorldId) => void) | undefined;
  onDifficultyPick: ((id: DifficultyId) => void) | undefined;
  onBossesToggle: (() => void) | undefined;
  private bossKey = -1;

  constructor(host: HTMLElement) {
    host.innerHTML = `
      <div class="hud">
        <div class="top">
          <div class="pill conn"><span class="dot"></span><span class="conn-text"></span></div>
          <div class="track-wrap">
            <div class="track" aria-label="Progresso até o castelo">
              <div class="track-clip"><div class="track-fill"></div></div>
              <i class="milestone" style="left:25%"></i><i class="milestone" style="left:50%"></i><i class="milestone" style="left:75%"></i>
              <div class="track-pct">0%</div>
              <div class="track-runner">🏃</div>
            </div>
            <div class="track-castle">🏰</div>
          </div>
          <div class="timer" aria-label="Tempo">0:00</div>
          <div class="pill world-chip" aria-label="Mundo atual"></div>
        </div>
        <div class="alerts">
          <button class="sound-gate" type="button"><span class="ico">🔊</span>Clique ou aperte uma tecla para ligar o som<small>o navegador só liga o som depois de um toque</small></button>
          <div class="away-alert" role="status"></div>
          <div class="toast" role="status"></div>
        </div>
        <div class="cards"></div>
        <div class="boss-panel" aria-live="polite">
          <div class="boss-head"><span class="boss-name">👹 Chefe!</span><span class="boss-say"></span></div>
          <div class="boss-bars"><div class="boss-hp" aria-label="Vida do chefe"><i></i></div><div class="boss-time" aria-label="Tempo do chefe"><i></i></div></div>
          <div class="boss-rows"></div>
        </div>
        <div class="center"><div class="flash"></div></div>
        <div class="lobby sticker">
          <div class="head">${logoHtml()}<p class="sub">Corra até o castelo!</p></div>
          <div class="inner">
            <ol class="steps">
              <li><span class="n">1</span><span class="big">🙌</span>Levante os <u>dois braços</u> para entrar</li>
              <li><span class="n">2</span><span class="big">🧍</span>Fique parado um instantinho</li>
              <li><span class="n">3</span><span class="big row">↔️⬆️⬇️</span>Mexa para os lados, <u>pule</u> e <u>agache</u></li>
            </ol>
            <div class="worlds" role="radiogroup" aria-label="Escolha o mundo">
              <h3 class="worlds-title">Escolha o mundo <small><kbd>N</kbd> troca</small></h3>
              <div class="world-cards">${WORLD_IDS.map((id) => {
                const w = WORLD_LABELS[id];
                return `<button type="button" class="world-card" role="radio" aria-checked="false" data-world="${id}"><span class="w-emoji">${w.emoji}</span><span class="w-name">${w.name}</span><span class="w-tag">${w.tagline}</span></button>`;
              }).join('')}</div>
            </div>
            <div class="diffs" role="radiogroup" aria-label="Escolha a dificuldade">
              <h3 class="worlds-title">Dificuldade <small><kbd>B</kbd> troca</small></h3>
              <div class="diff-cards">${DIFFICULTY_IDS.map((id) => {
                const d = DIFFICULTY_LABELS[id];
                return `<button type="button" class="diff-card" role="radio" aria-checked="false" data-diff="${id}"><span class="d-emoji">${d.emoji}</span><span class="d-text"><span class="d-name">${d.name}</span><span class="d-tag">${d.tagline}</span></span></button>`;
              }).join('')}</div>
            </div>
            <button type="button" class="boss-toggle" role="switch" aria-checked="true"><span class="bt-ico">👹</span><span class="bt-text"><b>Chefes no caminho</b><small>mexa os braços e as pernas para passar <kbd>E</kbd></small></span><span class="bt-state">LIGADO</span></button>
            <div class="chips"></div>
            <div class="status-row"><div class="lobby-count"></div><p class="lobby-msg"></p></div>
          </div>
        </div>
        <div class="finish sticker">
          <div class="confetti">${confettiHtml()}</div>
          <div class="head"><span class="castle">🏰</span><h2>Chegamos ao castelo! 🎉</h2></div>
          <div class="inner">
            <div class="podium"></div>
            <p class="sub">Nova rodada já já…</p>
          </div>
        </div>
        <div class="pipbox" aria-hidden="true">
          <canvas class="pip" width="320" height="180"></canvas>
          <span class="tag">ESPELHO</span><i class="live"></i><span class="empty">Fique na frente da câmera</span>
        </div>
        <div class="hints">
          <span class="hint"><kbd>F</kbd> tela cheia</span><span class="hint"><kbd>M</kbd> som <span class="mute-ico">🔊</span></span>
          <span class="hint"><kbd>Enter</kbd> iniciar</span><span class="hint"><kbd>R</kbd> reiniciar</span>
          <span class="hint"><kbd>L</kbd> novo grupo</span><span class="hint"><kbd>P</kbd> espelho</span><span class="hint"><kbd>X</kbd> inverter</span><span class="hint"><kbd>C</kbd> celular/webcam</span><span class="hint"><kbd>N</kbd> mundo</span><span class="hint"><kbd>B</kbd> dificuldade</span><span class="hint"><kbd>E</kbd> chefes</span>
        </div>
      </div>`;
    this.root = $(host, '.hud');
    this.pipBox = $(host, '.pipbox');
    this.pip = $(host, '.pip');
    this.cardsEl = $(host, '.cards');
    const chips = $(host, '.chips');
    this.root.querySelectorAll<HTMLButtonElement>('.world-card').forEach((b) => {
      b.addEventListener('click', () => { const id = b.dataset.world; if (id) this.onWorldPick?.(id as WorldId); });
    });
    this.root.querySelectorAll<HTMLButtonElement>('.diff-card').forEach((b) => {
      b.addEventListener('click', () => { const id = b.dataset.diff; if (id) this.onDifficultyPick?.(id as DifficultyId); });
    });
    $(this.root, '.boss-toggle').addEventListener('click', () => this.onBossesToggle?.());
    this.setDifficulty(DEFAULT_DIFFICULTY);
    this.setWorld(DEFAULT_WORLD);
    chips.innerHTML = [0, 1, 2, 3].map((i) => `<div class="chip" data-slot="${i}" data-state="empty" style="--c:${SLOT_COLORS[i]}"><b>${i + 1}</b><span></span></div>`).join('');
  }

  private set(key: string, el: Element, text: string): void {
    if (this.cache.get(key) === text) return;
    this.cache.set(key, text);
    el.textContent = text;
  }

  private setHtml(key: string, el: Element, html: string): void {
    if (this.cache.get(key) === html) return;
    this.cache.set(key, html);
    el.innerHTML = html;
  }

  private setAttr(key: string, el: Element, name: string, value: string): void {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.setAttribute(name, value);
  }

  private toggle(el: Element, cls: string, on: boolean): void {
    el.classList.toggle(cls, on);
  }

  /** Reinicia uma animacao CSS por classe e a remove depois (vale tambem com movimento reduzido). */
  private restart(el: Element, cls: string, ms = 700): void {
    el.classList.remove(cls);
    void (el as HTMLElement).offsetWidth;
    el.classList.add(cls);
    const key = el;
    clearTimeout(this.timers.get(key));
    this.timers.set(key, setTimeout(() => el.classList.remove(cls), ms));
  }

  /** Reflete o mundo atual: acento CSS (data-world), cartao selecionado e chip do topo. */
  setWorld(id: WorldId): void {
    const w = WORLD_LABELS[id];
    this.setAttr('world', this.root, 'data-world', id);
    this.set('worldchip', $(this.root, '.world-chip'), `${w.emoji} ${w.name}`);
    this.root.querySelectorAll<HTMLElement>('.world-card').forEach((b) => {
      const on = b.dataset.world === id;
      this.toggle(b, 'on', on);
      this.setAttr(`wc-${b.dataset.world}`, b, 'aria-checked', String(on));
    });
  }

  /** Reflete se os encontros com chefes estao ligados (chave do lobby). */
  setBosses(on: boolean): void {
    const b = $(this.root, '.boss-toggle');
    this.toggle(b, 'on', on);
    this.setAttr('bosssw', b, 'aria-checked', String(on));
    this.set('bossstate', $(b, '.bt-state'), on ? 'LIGADO' : 'DESLIGADO');
  }

  /** Painel do chefe: so aparece durante o encontro. Reescreve o HTML apenas quando o chefe muda. */
  private updateBoss(sim: GameSim): void {
    const panel = $(this.root, '.boss-panel');
    const boss = sim.boss;
    this.toggle(panel, 'show', !!boss && sim.phase === 'running');
    if (!boss) { this.bossKey = -1; return; }
    const spec = boss.spec;
    const rows = $(panel, '.boss-rows');
    if (this.bossKey !== spec.id) {
      this.bossKey = spec.id;
      this.set('bossname', $(panel, '.boss-name'), spec.kind === 'final' ? '🐲 Chefe final!' : '👹 Chefe!');
      rows.innerHTML = [0, 1, 2, 3].map((s) => `<div class="boss-row" data-slot="${s}" style="--c:${SLOT_COLORS[s]}"><b>${s + 1}</b><div class="boss-steps">${
        spec.steps.map((st) => `<span class="bstep">${idsOf(st.need).map((m) => MOVE_ICON[m]).join('<em>+</em>')}</span>`).join('<i>›</i>')
      }</div><div class="boss-ring"><i></i></div></div>`).join('');
      this.cache.delete('bossrows');
    }
    const defeated = boss.phase === 'defeated';
    const say = defeated ? (boss.tired ? '😴 O chefe cansou!' : '🎉 Vencemos!') : boss.phase === 'approach' ? 'Chefe à vista!' : 'Faça o movimento!';
    this.set('bosssay', $(panel, '.boss-say'), say);
    ($(panel, '.boss-hp i')).style.width = `${(boss.hp * 100).toFixed(1)}%`;
    ($(panel, '.boss-time i')).style.width = `${(Math.min(1, boss.timeLeft / spec.timeoutSec) * 100).toFixed(1)}%`;
    this.toggle($(panel, '.boss-time'), 'low', boss.phase === 'fight' && boss.timeLeft < 6);
    rows.querySelectorAll<HTMLElement>('.boss-row').forEach((row, s) => {
      const p = sim.players[s];
      const play = !!p && p.joined && !p.away && p.downT <= 0;
      this.toggle(row, 'off', !play);
      this.toggle(row, 'done', boss.done[s] === true);
      row.querySelectorAll<HTMLElement>('.bstep').forEach((st, i) => {
        const idx = boss.idx[s] as number;
        this.toggle(st, 'ok', i < idx);
        this.toggle(st, 'now', i === idx && !boss.done[s]);
      });
      ($(row, '.boss-ring i')).style.transform = `scaleX(${Math.min(1, (boss.hold[s] as number) / spec.holdSec).toFixed(2)})`;
    });
  }

  /** Reflete a dificuldade escolhida no cartao selecionado do lobby. */
  setDifficulty(id: DifficultyId): void {
    this.root.querySelectorAll<HTMLElement>('.diff-card').forEach((b) => {
      const on = b.dataset.diff === id;
      this.toggle(b, 'on', on);
      this.setAttr(`dc-${b.dataset.diff}`, b, 'aria-checked', String(on));
    });
  }

  togglePip(): boolean { this.pipOn = !this.pipOn; this.pipBox.style.display = this.pipOn ? 'block' : 'none'; return this.pipOn; }

  toast(text: string, ms = 2200): void {
    const el = $(this.root, '.toast');
    el.textContent = text;
    this.restart(el, 'show', ms);
  }

  flash(text: string, ms = 900): void {
    const el = $(this.root, '.flash');
    el.textContent = text;
    const kind = /^\d+$/.test(text) ? `n${text}` : text.startsWith('VAI') ? 'go' : 'turbo';
    el.className = `flash ${kind}`;
    void el.offsetWidth; // reinicia a animacao
    el.classList.add('pop');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { el.textContent = ''; el.className = 'flash'; }, ms);
  }

  private floatText(slot: number, text: string): void {
    const c = this.cards.get(slot);
    if (!c) return;
    const fx = document.createElement('span');
    fx.className = 'fx';
    fx.textContent = text;
    c.slotEl.appendChild(fx);
    setTimeout(() => fx.remove(), 950);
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
      case 'hit': this.toast(`Ai! ${slotName(e.slot)} bateu 💥`, 900); this.onHit(e.slot); break;
      case 'bossStart': this.toast(e.kind === 'final' ? '🐲 O chefe final apareceu!' : '👹 Um chefe no caminho!', 2200); break;
      case 'bossFight': this.flash('MEXA! 💪', 900); break;
      case 'bossHit': this.floatText(e.slot, e.step >= e.total ? '💥💥' : '💥'); break;
      case 'bossPlayerDone': this.toast(`${slotName(e.slot)} derrotou o chefe! ⭐`, 1600); break;
      case 'bossDefeated': this.toast(e.tired ? '😴 O chefe cansou e deixou passar!' : '🎉 Chefe derrotado!', 2400); break;
      case 'coin': this.floatText(e.slot, `+${e.points}`); break;
      case 'passed': if (e.points > 0) this.floatText(e.slot, `+${e.points}`); break;
      case 'heart': this.floatText(e.slot, '+♥'); break;
      case 'star': this.floatText(e.slot, '⭐'); break;
      default: break;
    }
  }

  private onHit(slot: number): void {
    const c = this.cards.get(slot);
    if (c) this.restart(c.card, 'shake', 600);
  }

  private makeCard(slot: number): CardRefs {
    const slotEl = document.createElement('div');
    slotEl.className = 'slot';
    slotEl.dataset.slot = String(slot);
    slotEl.style.setProperty('--c', slotColor(slot));
    slotEl.innerHTML = `
      <div class="card">
        <div class="band"><b>${slot + 1}</b><span>${slotName(slot)}</span><em class="mult"></em></div>
        <div class="body">
          <div class="score-row"><div class="score"><span class="num">0</span><small>pts</small></div><div class="coins"></div></div>
          <div class="hearts"></div>
        </div>
      </div>
      <div class="note"></div>`;
    return {
      slotEl, card: $(slotEl, '.card'), hearts: $(slotEl, '.hearts'), score: $(slotEl, '.score'), scoreNum: $(slotEl, '.num'),
      coins: $(slotEl, '.coins'), mult: $(slotEl, '.mult'), note: $(slotEl, '.note'), prevScore: 0, prevLives: -1,
    };
  }

  /** Mantem os cartoes em sincronia com os jogadores sem recriar (nem reanimar) os que ja existem. */
  private syncCards(slots: readonly number[]): void {
    for (const [slot, c] of this.cards) {
      if (slots.includes(slot)) continue;
      c.slotEl.remove();
      this.cards.delete(slot);
    }
    for (const slot of slots) {
      if (this.cards.has(slot)) continue;
      const refs = this.makeCard(slot);
      const next = [...this.cards.entries()].filter(([s]) => s > slot).sort((a, b) => a[0] - b[0])[0];
      this.cardsEl.insertBefore(refs.slotEl, next ? next[1].slotEl : null);
      this.cards.set(slot, refs);
      for (const k of 'hskmn') this.cache.delete(`${k}${slot}`);
    }
  }

  update(sim: GameSim, controller: GameController, status: HudStatus): void {
    const phase = sim.phase;
    const r = this.root;
    r.dataset.phase = phase;
    this.updateBoss(sim);

    // topo
    const conn = $(r, '.conn');
    const web = status.source === 'webcam';
    const icon = web ? '💻' : '📷';
    const who = web ? 'webcam' : 'celular';
    const text = status.sourceNote ?? (status.demo ? 'DEMO (sem câmera)' : status.connected ? `${icon} ${who} ${status.fps ? Math.round(status.fps) + ' fps' : 'ok'}` : `${icon} aguardando ${who}…`);
    this.set('conn', $(r, '.conn-text'), text);
    const dot = $(conn, '.dot');
    const dotClass = `dot ${status.demo ? 'warn' : status.connected ? 'ok' : 'bad'}`;
    this.setAttr('dot', dot, 'class', dotClass);
    this.toggle(conn, 'bad', !status.demo && !status.connected);
    const p = sim.progress;
    ($(r, '.track-fill')).style.width = `${(p * 100).toFixed(1)}%`;
    ($(r, '.track-runner')).style.left = `${(p * 100).toFixed(1)}%`;
    this.set('pct', $(r, '.track-pct'), `${Math.round(p * 100)}%`);
    this.toggle($(r, '.track-wrap'), 'near', p >= 0.75 && phase === 'running');
    r.querySelectorAll('.milestone').forEach((m, i) => this.toggle(m, 'hit', p >= (i + 1) * 0.25));
    this.set('time', $(r, '.timer'), formatTime(sim.elapsed));

    // cartoes dos jogadores
    const joined = sim.activePlayers;
    this.syncCards(joined.map((j) => j.slot));
    const awayNames: string[] = [];
    for (const j of joined) {
      const c = this.cards.get(j.slot);
      if (!c) continue;
      const frame: SlotFrame | undefined = controller.frames[j.slot];
      const state = controller.keyboardSlots.has(j.slot) ? 'kb' : frame?.state ?? 'empty';
      this.setHtml(`h${j.slot}`, c.hearts, heartsHtml(j.lives, sim.cfg.maxLives));
      if (c.prevLives >= 0 && j.lives > c.prevLives) this.restart(c.hearts, 'gain', 700);
      c.prevLives = j.lives;
      this.set(`s${j.slot}`, c.scoreNum, String(j.score));
      if (j.score > c.prevScore) this.restart(c.score, 'pulse', 500);
      c.prevScore = j.score;
      this.set(`k${j.slot}`, c.coins, `${j.coins} 🪙`);
      const mult = j.multiplier > 1 ? `x${j.multiplier}` : '';
      this.set(`m${j.slot}`, c.mult, mult);
      this.toggle(c.mult, 'on', mult !== '');
      const isAway = j.away || state === 'ghost';
      let note = '';
      let warn = false;
      if (j.downT > 0) note = `💤 descansando ${Math.ceil(j.downT)}…`;
      else if (j.starT > 0) note = `⭐ invencível ${Math.ceil(j.starT)}`;
      else if (state === 'calibrating') note = '🧍 fique parado…';
      else if (isAway) { note = '👀 volte para a câmera!'; warn = true; }
      else if (frame?.gesture.outOfZone) { note = '↔️ entre no quadro'; warn = true; }
      this.set(`n${j.slot}`, c.note, note);
      this.toggle(c.note, 'on', note !== '');
      this.toggle(c.note, 'warn', warn);
      this.toggle(c.card, 'away', isAway);
      this.toggle(c.card, 'down', j.downT > 0);
      this.toggle(c.card, 'star', j.starT > 0 && j.downT <= 0);
      if (isAway) awayNames.push(slotName(j.slot));
    }

    // aviso grande: alguem saiu da camera durante a corrida
    const playing = phase === 'running' || phase === 'countdown';
    const alert = $(r, '.away-alert');
    this.toggle(alert, 'show', playing && awayNames.length > 0);
    if (awayNames.length > 0) {
      const who = awayNames.length === 1 ? awayNames[0] : `${awayNames.slice(0, -1).join(', ')} e ${awayNames[awayNames.length - 1]}`;
      this.set('away', alert, `👀 ${who}, ${awayNames.length === 1 ? 'volte' : 'voltem'} para a câmera!`);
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
        this.setAttr(`cs${i}`, chip, 'data-state', st);
        this.toggle(chip, 'on', st !== 'empty');
      }
      let msg = 'Levante os braços para entrar — ou aperte Enter para começar';
      let count = '';
      if (sim.joinedCount > 0) {
        const left = Math.max(0, Math.ceil(sim.cfg.autoStartSec - sim.lobbyTimer));
        if (controller.slots.states.includes('calibrating')) msg = 'Aguardando todo mundo ficar pronto…';
        else { msg = 'para começar — mais alguém? Levante os braços!'; count = String(left); }
      }
      this.set('lobbymsg', $(r, '.lobby-msg'), msg);
      this.set('lobbycount', $(r, '.lobby-count'), count);
      this.toggle($(r, '.lobby-count'), 'on', count !== '');
      this.toggle($(r, '.lobby-msg'), 'center-only', count === '');
    }

    // fim de rodada
    const showFinish = phase === 'finished';
    this.toggle($(r, '.finish'), 'show', showFinish);
    if (showFinish) {
      if (this.cache.get('rank') !== JSON.stringify(sim.ranking)) {
        this.cache.set('rank', JSON.stringify(sim.ranking));
        const medals = ['🥇', '🥈', '🥉', '🏅'];
        $(r, '.podium').innerHTML = sim.ranking.map((e, i) => `
          <div class="place${e.place === 1 ? ' first' : ''}" style="--c:${slotColor(e.slot)};--i:${i}">
            <span class="medal">${medals[e.place - 1] ?? '🏅'}</span><span class="avatar">${e.slot + 1}</span>
            <span class="name">${slotName(e.slot)}<small>${e.coins} 🪙 · ${hearts(e.lives)}${e.perfect ? ' · ✨ perfeito' : ''}</small></span>
            <span class="pts">${e.score}<small>pts</small></span>
          </div>`).join('');
      }
      const left = Math.max(0, Math.ceil(sim.cfg.finishHoldSec - sim.phaseTime));
      this.set('nextround', $(r, '.finish .sub'), `Nova rodada em ${left}s… (Enter para já)`);
    }

    // som e dicas
    this.toggle($(r, '.sound-gate'), 'show', status.soundLocked);
    this.toggle(r, 'sound-locked', status.soundLocked);
    this.set('mute', $(r, '.mute-ico'), status.muted ? '🔇' : '🔊');
  }

  /** Mini "espelho": esqueletos coloridos por jogador, para as criancas se verem. */
  drawPip(people: readonly Person[], frames: readonly SlotFrame[], flipX: boolean): void {
    if (!this.pipOn) return;
    const g = this.pip.getContext('2d');
    if (!g) return;
    this.toggle(this.pipBox, 'nopeople', people.length === 0);
    const { width: w, height: h } = this.pip;
    g.clearRect(0, 0, w, h);
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#3b2f5c'); bg.addColorStop(1, '#241a3b');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // grade de 3 faixas (esquerda / meio / direita)
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.setLineDash([6, 8]);
    for (const f of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(w * f, 0); g.lineTo(w * f, h); g.stroke(); }
    g.setLineDash([]);
    const slotOf = new Map<number, number>();
    frames.forEach((f) => { if (f && f.trackerId !== null) slotOf.set(f.trackerId, f.slot); });
    g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const p of people) {
      const slot = slotOf.get(p.id);
      const col = slot === undefined ? 'rgba(255,255,255,.4)' : slotColor(slot);
      const X = (x: number) => (flipX ? 1 - x : x) * w;
      for (const [a, b] of BONES) {
        const A = p.kp[a]; const B = p.kp[b];
        if (!A || !B || A[2] < 0.3 || B[2] < 0.3) continue;
        g.strokeStyle = '#2b2140'; g.lineWidth = 10;
        g.beginPath(); g.moveTo(X(A[0]), A[1] * h); g.lineTo(X(B[0]), B[1] * h); g.stroke();
        g.strokeStyle = col; g.lineWidth = 5.5;
        g.beginPath(); g.moveTo(X(A[0]), A[1] * h); g.lineTo(X(B[0]), B[1] * h); g.stroke();
      }
      const nose = p.kp[KP.nose];
      if (nose && nose[2] > 0.3) {
        const nx = X(nose[0]); const ny = nose[1] * h;
        g.fillStyle = col; g.strokeStyle = '#2b2140'; g.lineWidth = 4;
        g.beginPath(); g.arc(nx, ny, 12, 0, Math.PI * 2); g.fill(); g.stroke();
        if (slot !== undefined) {
          g.fillStyle = '#2b2140'; g.font = '800 15px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(String(slot + 1), nx, ny + 1);
        }
      }
    }
  }
}
