import { DEFAULT_GESTURES, GestureTracker, type GestureConfig, type GestureOutput } from './gestures';
import { SIG_SAME, SWAP_MARGIN, blendSig, sigDistance, type Signature } from './appearance';
import { armsRaised, bodyX } from './skeleton';
import { MAX_PLAYERS, type Person } from './types';

/** Distancia maxima em x (imagem 0..1) para reatar por cor; cruzar com outra crianca pode afastar bastante. */
const SIG_MAX_DX = 0.5;
/** Tempo seguido de evidencia antes de trocar IDs, para nao reagir a um quadro ruim. */
const SWAP_HOLD_SEC = 0.25;
/** Teto do dt contado como evidencia: um quadro atrasado nao pode pular a espera sozinho. */
const MAX_VOTE_DT = 0.1;

export type SlotState = 'empty' | 'calibrating' | 'active' | 'ghost';

export interface SlotConfig {
  readonly joinHoldSec: number;      // bracos levantados por X s para entrar
  readonly settleSec: number;        // bracos abaixados por X s antes de calibrar
  readonly lostGraceSec: number;     // sumiu por X s => ghost
  readonly ghostSec: number;         // ghost ate liberar o slot
  readonly reattachDistance: number; // distancia maxima em x para reatar
  readonly gestures: Partial<GestureConfig>;
}

export const DEFAULT_SLOTS: SlotConfig = {
  joinHoldSec: 0.5, settleSec: 0.4, lostGraceSec: 0.4, ghostSec: 3, reattachDistance: 0.2, gestures: {},
};

export type SlotEvent =
  | { type: 'joined'; slot: number }
  | { type: 'calibrated'; slot: number }
  | { type: 'ghost'; slot: number }
  | { type: 'reattached'; slot: number }
  | { type: 'released'; slot: number }
  | { type: 'swapped'; slots: readonly [number, number] };

export interface SlotFrame {
  readonly slot: number;
  readonly state: SlotState;
  readonly trackerId: number | null;
  readonly present: boolean;     // pessoa visivel agora
  readonly person: Person | null;
  readonly gesture: GestureOutput;
}

interface Slot {
  state: SlotState;
  trackerId: number | null;
  tracker: GestureTracker;
  lastRawX: number;
  lastSeen: number;
  ghostSince: number;
  settle: number;
  wasCalibrated: boolean;
  /** cor media da roupa do jogador (para reidentificar apos cruzamentos) */
  sig: Signature | null;
}

const EMPTY_GESTURE: GestureOutput = {
  present: false, calibrated: false, x: 0.5, outOfZone: false, jumpStart: false, crouching: false, posture: 'stand', relHip: 0,
};

export class SlotManager {
  private readonly cfg: SlotConfig;
  private readonly slots: Slot[];
  private readonly raisedSince = new Map<number, number>();
  private flipX: boolean;
  /** quadros seguidos em que o par trocado explica melhor as cores (por par de slots) */
  private readonly swapVotes = new Map<string, number>();

  constructor(cfg: Partial<SlotConfig> = {}, maxPlayers = MAX_PLAYERS) {
    this.cfg = { ...DEFAULT_SLOTS, ...cfg };
    this.flipX = this.cfg.gestures.flipX ?? DEFAULT_GESTURES.flipX;
    this.slots = Array.from({ length: maxPlayers }, () => this.emptySlot());
  }

  private emptySlot(): Slot {
    return {
      state: 'empty', trackerId: null, tracker: new GestureTracker({ ...this.cfg.gestures, flipX: this.flipX }),
      lastRawX: 0.5, lastSeen: 0, ghostSince: 0, settle: 0, wasCalibrated: false, sig: null,
    };
  }

  setFlip(flipX: boolean): void {
    this.flipX = flipX;
    for (const s of this.slots) s.tracker.setFlip(flipX);
  }

  get states(): SlotState[] { return this.slots.map((s) => s.state); }
  get occupied(): number { return this.slots.filter((s) => s.state !== 'empty').length; }

  /** Libera todos os slots (ex.: reiniciar rodada com gente nova). */
  reset(): void {
    for (let i = 0; i < this.slots.length; i++) this.slots[i] = this.emptySlot();
    this.raisedSince.clear();
  }

  update(
    now: number,
    dt: number,
    people: readonly Person[],
    opts: { allowJoin?: boolean; blocked?: ReadonlySet<number> } = {},
  ): { frames: SlotFrame[]; events: SlotEvent[] } {
    const allowJoin = opts.allowJoin ?? true;
    const blocked = opts.blocked ?? new Set<number>();
    const events: SlotEvent[] = [];
    const byId = new Map(people.map((p) => [p.id, p] as const));
    events.push(...this.fixSwappedIds(byId, dt));
    const boundIds = new Set(this.slots.filter((s) => s.trackerId !== null).map((s) => s.trackerId as number));

    // 1) quem tem slot: atualiza presenca / ghost / liberacao
    const frames: SlotFrame[] = new Array<SlotFrame>(this.slots.length);
    this.slots.forEach((s, i) => {
      if (s.state === 'empty') return;
      const person = s.trackerId !== null ? byId.get(s.trackerId) ?? null : null;
      if (person) {
        s.lastSeen = now;
        s.lastRawX = bodyX(person);
        if (person.sig && !this.hasPendingSwap(i)) s.sig = s.sig === null ? person.sig : sigDistance(s.sig, person.sig) < SIG_SAME ? blendSig(s.sig, person.sig) : s.sig;
        if (s.state === 'ghost') { s.state = s.wasCalibrated ? 'active' : 'calibrating'; events.push({ type: 'reattached', slot: i }); }
      } else {
        const away = now - s.lastSeen;
        if (s.state !== 'ghost' && away > this.cfg.lostGraceSec) {
          s.state = 'ghost';
          s.ghostSince = now;
          events.push({ type: 'ghost', slot: i });
        } else if (s.state === 'ghost' && now - s.ghostSince > this.cfg.ghostSec) {
          this.slots[i] = this.emptySlot();
          events.push({ type: 'released', slot: i });
        }
      }
    });

    // 2) pessoas sem slot: reatar a ghost proximo ou entrar com bracos levantados
    for (const p of people) {
      if (boundIds.has(p.id)) continue;
      const raised = armsRaised(p);
      if (!raised) this.raisedSince.delete(p.id);

      const ghostIdx = this.nearestGhost(bodyX(p), p.sig ?? null);
      if (ghostIdx !== null) {
        const s = this.slots[ghostIdx] as Slot;
        s.trackerId = p.id;
        s.state = s.wasCalibrated ? 'active' : 'calibrating';
        s.lastSeen = now;
        s.lastRawX = bodyX(p);
        s.tracker.retainCalibration();
        boundIds.add(p.id);
        events.push({ type: 'reattached', slot: ghostIdx });
        continue;
      }
      if (!raised || !allowJoin) continue;
      const since = this.raisedSince.get(p.id) ?? now;
      this.raisedSince.set(p.id, since);
      if (now - since < this.cfg.joinHoldSec) continue;
      const free = this.slots.findIndex((s, i) => s.state === 'empty' && !blocked.has(i));
      if (free < 0) continue; // 5o jogador e ignorado
      const s = this.slots[free] as Slot;
      s.state = 'calibrating';
      s.trackerId = p.id;
      s.lastSeen = now;
      s.lastRawX = bodyX(p);
      s.settle = 0;
      s.wasCalibrated = false;
      s.tracker.beginCalibration();
      boundIds.add(p.id);
      this.raisedSince.delete(p.id);
      events.push({ type: 'joined', slot: free });
    }
    for (const id of [...this.raisedSince.keys()]) if (!byId.has(id)) this.raisedSince.delete(id);

    // 3) gestos
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i] as Slot;
      if (s.state === 'empty') { frames[i] = this.frame(i, s, null, EMPTY_GESTURE); continue; }
      const person = s.trackerId !== null ? byId.get(s.trackerId) ?? null : null;
      let gesture: GestureOutput;
      if (s.state === 'calibrating' && person) {
        if (armsRaised(person)) s.settle = 0; else s.settle += dt;
        // so calibra com a crianca em pe e parada (bracos abaixados ha um tempo)
        gesture = s.settle >= this.cfg.settleSec ? s.tracker.update(person, dt) : s.tracker.followOnly(person, dt);
        if (s.tracker.isCalibrated) { s.state = 'active'; s.wasCalibrated = true; events.push({ type: 'calibrated', slot: i }); }
      } else if (s.state === 'active' && person) {
        gesture = s.tracker.update(person, dt);
      } else {
        gesture = { ...EMPTY_GESTURE, calibrated: s.wasCalibrated, x: s.tracker.lastX };
      }
      frames[i] = this.frame(i, s, person, { ...gesture, x: person ? gesture.x : s.tracker.lastX });
    }
    return { frames, events };
  }

  /**
   * Ghost mais provavel para quem acabou de aparecer. Com assinatura de roupa dos dois lados, a cor decide
   * (a posicao so desempata e pode estar longe, pois a crianca cruzou com outra); senao vale so a posicao.
   */
  private nearestGhost(rawX: number, sig: Signature | null): number | null {
    let best: number | null = null;
    let bestCost = Infinity;
    this.slots.forEach((s, i) => {
      if (s.state !== 'ghost') return;
      const dx = Math.abs(s.lastRawX - rawX);
      let cost: number;
      if (sig && s.sig) {
        const ds = sigDistance(s.sig, sig);
        if (ds > SIG_SAME || dx > SIG_MAX_DX) return;
        cost = ds / SIG_SAME + dx / SIG_MAX_DX;
      } else {
        if (dx > this.cfg.reattachDistance) return;
        cost = dx / this.cfg.reattachDistance;
      }
      if (cost < bestCost) { bestCost = cost; best = i; }
    });
    return best;
  }

  /**
   * O ByteTrack pode trocar os IDs quando duas criancas se tapam. Se a cor da roupa de cada jogador
   * combina claramente melhor com a pessoa do outro por alguns quadros seguidos, troca os vinculos.
   */
  private hasPendingSwap(slot: number): boolean {
    for (const k of this.swapVotes.keys()) {
      const [a, b] = k.split('-').map(Number);
      if (a === slot || b === slot) return true;
    }
    return false;
  }

  private fixSwappedIds(byId: ReadonlyMap<number, Person>, rawDt: number): SlotEvent[] {
    const dt = Math.min(rawDt, MAX_VOTE_DT);
    const live: { i: number; s: Slot; p: Person }[] = [];
    this.slots.forEach((s, i) => {
      if (s.state === 'empty' || s.state === 'ghost' || s.trackerId === null || s.sig === null) return;
      const p = byId.get(s.trackerId);
      if (p?.sig) live.push({ i, s, p });
    });
    const seen = new Set<string>();
    for (let a = 0; a < live.length; a++) {
      for (let b = a + 1; b < live.length; b++) {
        const A = live[a] as (typeof live)[number];
        const B = live[b] as (typeof live)[number];
        const key = `${A.i}-${B.i}`;
        seen.add(key);
        const cur = sigDistance(A.s.sig as Signature, A.p.sig as Signature) + sigDistance(B.s.sig as Signature, B.p.sig as Signature);
        const swapped = sigDistance(A.s.sig as Signature, B.p.sig as Signature) + sigDistance(B.s.sig as Signature, A.p.sig as Signature);
        if (cur - swapped <= SWAP_MARGIN) { this.swapVotes.delete(key); continue; }
        const held = (this.swapVotes.get(key) ?? 0) + dt;
        if (held < SWAP_HOLD_SEC) { this.swapVotes.set(key, held); continue; }
        this.swapVotes.delete(key);
        const t = A.s.trackerId;
        A.s.trackerId = B.s.trackerId;
        B.s.trackerId = t;
        A.s.lastRawX = bodyX(B.p);
        B.s.lastRawX = bodyX(A.p);
        // o detector de gestos de cada slot ainda tem o estado da outra crianca: zera o que e transitorio
        for (const s of [A.s, B.s]) {
          if (s.state === 'calibrating') s.tracker.beginCalibration(); else s.tracker.retainCalibration();
        }
        this.swapVotes.clear();
        return [{ type: 'swapped', slots: [A.i, B.i] }]; // `live` ficou desatualizado: o proximo quadro reavalia
      }
    }
    for (const k of [...this.swapVotes.keys()]) if (!seen.has(k)) this.swapVotes.delete(k);
    return [];
  }

  private frame(slot: number, s: Slot, person: Person | null, gesture: GestureOutput): SlotFrame {
    return { slot, state: s.state, trackerId: s.trackerId, present: person !== null, person, gesture };
  }
}
