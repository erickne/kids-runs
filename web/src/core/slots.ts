import { DEFAULT_GESTURES, GestureTracker, type GestureConfig, type GestureOutput } from './gestures';
import { armsRaised, bodyX } from './skeleton';
import { MAX_PLAYERS, type Person } from './types';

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
  | { type: 'released'; slot: number };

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
}

const EMPTY_GESTURE: GestureOutput = {
  present: false, calibrated: false, x: 0.5, outOfZone: false, jumpStart: false, crouching: false, posture: 'stand', relHip: 0,
};

export class SlotManager {
  private readonly cfg: SlotConfig;
  private readonly slots: Slot[];
  private readonly raisedSince = new Map<number, number>();
  private flipX: boolean;

  constructor(cfg: Partial<SlotConfig> = {}, maxPlayers = MAX_PLAYERS) {
    this.cfg = { ...DEFAULT_SLOTS, ...cfg };
    this.flipX = this.cfg.gestures.flipX ?? DEFAULT_GESTURES.flipX;
    this.slots = Array.from({ length: maxPlayers }, () => this.emptySlot());
  }

  private emptySlot(): Slot {
    return {
      state: 'empty', trackerId: null, tracker: new GestureTracker({ ...this.cfg.gestures, flipX: this.flipX }),
      lastRawX: 0.5, lastSeen: 0, ghostSince: 0, settle: 0, wasCalibrated: false,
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
    const boundIds = new Set(this.slots.filter((s) => s.trackerId !== null).map((s) => s.trackerId as number));

    // 1) quem tem slot: atualiza presenca / ghost / liberacao
    const frames: SlotFrame[] = new Array<SlotFrame>(this.slots.length);
    this.slots.forEach((s, i) => {
      if (s.state === 'empty') return;
      const person = s.trackerId !== null ? byId.get(s.trackerId) ?? null : null;
      if (person) {
        s.lastSeen = now;
        s.lastRawX = bodyX(person);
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

      const ghostIdx = this.nearestGhost(bodyX(p));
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

  private nearestGhost(rawX: number): number | null {
    let best: number | null = null;
    let bestD = this.cfg.reattachDistance;
    this.slots.forEach((s, i) => {
      if (s.state !== 'ghost') return;
      const d = Math.abs(s.lastRawX - rawX);
      if (d <= bestD) { bestD = d; best = i; }
    });
    return best;
  }

  private frame(slot: number, s: Slot, person: Person | null, gesture: GestureOutput): SlotFrame {
    return { slot, state: s.state, trackerId: s.trackerId, present: person !== null, person, gesture };
  }
}
