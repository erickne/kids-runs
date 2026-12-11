import { MoveDetector } from './moves';
import { KeyboardInput } from './keyboard';
import { GameSim, NO_INPUT, type PlayerInput, type SimConfig, type SimEvent } from './sim';
import { SlotManager, type SlotConfig, type SlotEvent, type SlotFrame } from './slots';
import { MAX_PLAYERS, type Person } from './types';

export type ControlAction = 'start' | 'restart' | 'lobby';

export interface ControllerOptions {
  readonly sim?: Partial<SimConfig>;
  readonly slots?: Partial<SlotConfig>;
  readonly seed?: number;
  readonly keyboard?: boolean;
}

/** Cola entre poses (ou teclado), slots de jogador e simulacao. */
export class GameController {
  readonly sim: GameSim;
  readonly slots: SlotManager;
  readonly keyboard = new KeyboardInput();
  frames: SlotFrame[] = [];
  slotEvents: SlotEvent[] = [];
  /** Historico recente de eventos dos jogadores (entrada, fantasma, troca de IDs...) para diagnosticar bugs. */
  readonly eventLog: { t: number; dist: number; event: SlotEvent; trackerIds: (number | null)[] }[] = [];
  private people: readonly Person[] = [];
  private readonly kbOwned = new Set<number>();
  private readonly keyboardEnabled: boolean;
  private flipX = true;
  private readonly detectors = Array.from({ length: MAX_PLAYERS }, () => new MoveDetector());

  constructor(opts: ControllerOptions = {}) {
    this.sim = new GameSim(opts.sim, opts.seed ?? 1);
    this.slots = new SlotManager(opts.slots);
    this.keyboardEnabled = opts.keyboard ?? true;
  }

  get keyboardSlots(): ReadonlySet<number> { return this.kbOwned; }

  onPoses(people: readonly Person[]): void { this.people = people; }
  setFlip(flipX: boolean): void { this.flipX = flipX; this.slots.setFlip(flipX); }

  control(action: ControlAction): SimEvent[] {
    switch (action) {
      case 'start':
        return this.sim.start();
      case 'restart': {
        const ev = this.sim.toLobby();
        return [...ev, ...this.sim.start()];
      }
      case 'lobby': {
        const ev = this.sim.toLobby();
        this.sim.clearPlayers();
        this.slots.reset();
        this.kbOwned.clear();
        return ev;
      }
    }
  }

  update(now: number, dt: number): SimEvent[] {
    const events: SimEvent[] = [];
    const lobby = this.sim.phase === 'lobby';

    // teclado: tocar numa tecla "assume" o slot (so no lobby)
    if (this.keyboardEnabled) {
      for (const slot of this.keyboard.takeTouched()) {
        if (this.kbOwned.has(slot)) continue;
        if (lobby && this.slots.states[slot] === 'empty') {
          this.kbOwned.add(slot);
          this.keyboard.setX(slot, 0.5);
          events.push(...this.sim.join(slot));
        }
      }
    }

    const { frames, events: slotEvents } = this.slots.update(now, dt, this.people, { allowJoin: lobby, blocked: this.kbOwned });
    this.frames = frames;
    this.slotEvents = slotEvents;
    for (const event of slotEvents) {
      this.eventLog.push({ t: Math.round(now * 100) / 100, dist: Math.round(this.sim.dist), event, trackerIds: frames.map((f) => f.trackerId) });
      if (this.eventLog.length > 200) this.eventLog.shift();
      console.info('[slots]', JSON.stringify(event), 'ids', frames.map((f) => f.trackerId).join(','));
    }
    for (const e of slotEvents) {
      if (e.type === 'joined') events.push(...this.sim.join(e.slot));
      else if (e.type === 'released') events.push(...this.sim.leave(e.slot));
    }

    for (let slot = 0; slot < MAX_PLAYERS; slot++) {
      this.sim.setInput(slot, this.inputFor(slot, frames[slot], dt));
    }

    // nao inicia a corrida enquanto alguem ainda calibra
    if (lobby && this.slots.states.includes('calibrating')) this.sim.lobbyTimer = 0;

    events.push(...this.sim.update(dt));
    return events;
  }

  private inputFor(slot: number, frame: SlotFrame | undefined, dt: number): PlayerInput {
    if (this.kbOwned.has(slot)) return this.keyboard.step(slot, dt);
    if (!frame || frame.state === 'empty') return NO_INPUT;
    const g = frame.gesture;
    const present = frame.present && frame.state !== 'ghost';
    const moves = this.detectors[slot]?.update(present ? frame.person : null, dt, this.flipX) ?? 0;
    return { present, x: g.x, jumpStart: g.jumpStart, crouching: g.crouching, moves };
  }
}
