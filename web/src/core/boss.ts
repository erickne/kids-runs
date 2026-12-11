import { MOVE, maskOf, type MoveId, type MoveMask } from './moves';

/** Um passo do encontro: o jogador precisa fazer TODOS os movimentos da mascara ao mesmo tempo, por `holdSec`. */
export interface BossStep { readonly need: MoveMask }

export type BossKind = 'mid' | 'final';

export interface BossSpec {
  readonly id: number;
  readonly kind: BossKind;
  readonly z: number;           // posicao do chefe na pista (m)
  readonly steps: readonly BossStep[];
  readonly holdSec: number;     // tempo segurando o movimento para valer o passo
  readonly timeoutSec: number;  // se ninguem consegue, o chefe "cansa" e deixa passar
}

/** Receita para gerar os encontros de uma pista. */
export interface BossPlan {
  readonly mid: boolean;
  readonly final: boolean;
  readonly midSteps: number;
  readonly finalSteps: number;
  readonly pool: readonly MoveId[];      // movimentos simples permitidos
  readonly combosFrom: 'never' | 'final' | 'always'; // passos com dois movimentos ao mesmo tempo
  readonly holdSec: number;
  readonly timeoutSec: number;
}

export const BOSS_APPROACH_M = 26;   // comeca a frear a esta distancia do ponto de parada
export const BOSS_STOP_GAP_M = 14;   // a turma para a esta distancia do chefe
export const BOSS_DEFEAT_SEC = 2.6;  // comemoracao antes de seguir

/** Gerador de numeros pseudo-aleatorios minimo (mesma interface que o da pista). */
export interface RngLike { int(a: number, b: number): number; chance(p: number): boolean }

/** Monta uma sequencia sem repetir o mesmo passo duas vezes seguidas. */
export function makeSteps(count: number, plan: BossPlan, rng: RngLike, combos: boolean): BossStep[] {
  const steps: BossStep[] = [];
  let last = -1;
  for (let i = 0; i < count; i++) {
    const wantCombo = combos && i === count - 1 && count >= 2; // o ultimo passo e a "combinacao"
    let need = 0;
    for (let tries = 0; tries < 8; tries++) {
      if (wantCombo) {
        const arms = plan.pool.filter((m) => m.startsWith('arm'));
        const legs = plan.pool.filter((m) => m.startsWith('leg'));
        const a = arms[rng.int(0, arms.length - 1)];
        const l = legs[rng.int(0, legs.length - 1)];
        need = a && l ? maskOf(a, l) : maskOf(...plan.pool.slice(0, 2));
      } else {
        need = MOVE[plan.pool[rng.int(0, plan.pool.length - 1)] as MoveId];
      }
      if (need !== last) break;
    }
    steps.push({ need });
    last = need;
  }
  return steps;
}

export function planBosses(length: number, leadOut: number, plan: BossPlan, rng: RngLike): BossSpec[] {
  const out: BossSpec[] = [];
  const base = { holdSec: plan.holdSec, timeoutSec: plan.timeoutSec };
  if (plan.mid) {
    out.push({ id: out.length, kind: 'mid', z: Math.round(length * 0.5), steps: makeSteps(plan.midSteps, plan, rng, plan.combosFrom === 'always'), ...base });
  }
  if (plan.final) {
    const z = Math.round(length - Math.max(30, leadOut * 0.6));
    out.push({ id: out.length, kind: 'final', z, steps: makeSteps(plan.finalSteps, plan, rng, plan.combosFrom !== 'never'), ...base });
  }
  return out;
}

export type BossEvent =
  | { type: 'fight' }
  | { type: 'hit'; slot: number; step: number; total: number }
  | { type: 'playerDone'; slot: number }
  | { type: 'defeated'; tired: boolean };

/** Estado de um encontro em andamento (puro: o GameSim so alimenta com o tempo e os movimentos). */
export class BossEncounter {
  phase: 'approach' | 'fight' | 'defeated' = 'approach';
  t = 0;               // tempo de luta
  defeatT = 0;
  tired = false;
  readonly idx = [0, 0, 0, 0];
  readonly hold = [0, 0, 0, 0];
  readonly done = [false, false, false, false];
  private active = 0;

  constructor(readonly spec: BossSpec, readonly stopDist: number) {}

  /** Passo atual do jogador (null se ja terminou). */
  stepOf(slot: number): BossStep | null { return this.spec.steps[this.idx[slot] as number] ?? null; }

  /** Vida restante do chefe, 1 -> 0 (soma do progresso dos jogadores que participam). */
  get hp(): number {
    const n = this.spec.steps.length;
    if (this.phase === 'defeated') return 0;
    if (this.active === 0 || n === 0) return 1;
    let doneSteps = 0;
    for (let s = 0; s < 4; s++) if (this.done[s] || (this.idx[s] as number) > 0) doneSteps += this.idx[s] as number;
    return Math.max(0, 1 - doneSteps / (n * this.active));
  }

  get timeLeft(): number { return Math.max(0, this.spec.timeoutSec - this.t); }

  startFight(): BossEvent[] {
    this.phase = 'fight';
    this.t = 0;
    return [{ type: 'fight' }];
  }

  /** `eligible[slot]`: joga e esta presente; `moves[slot]`: movimentos ativos agora. */
  stepFight(dt: number, eligible: readonly boolean[], moves: readonly MoveMask[]): BossEvent[] {
    const ev: BossEvent[] = [];
    if (this.phase !== 'fight') return ev;
    this.t += dt;
    const n = this.spec.steps.length;
    this.active = eligible.filter(Boolean).length;
    for (let s = 0; s < 4; s++) {
      if (!eligible[s] || this.done[s]) continue;
      const step = this.stepOf(s);
      if (!step) continue;
      if (((moves[s] ?? 0) & step.need) === step.need) this.hold[s] = (this.hold[s] as number) + dt;
      else this.hold[s] = Math.max(0, (this.hold[s] as number) - dt * 1.5);
      if ((this.hold[s] as number) >= this.spec.holdSec) {
        this.idx[s] = (this.idx[s] as number) + 1;
        this.hold[s] = 0;
        ev.push({ type: 'hit', slot: s, step: this.idx[s] as number, total: n });
        if ((this.idx[s] as number) >= n) { this.done[s] = true; ev.push({ type: 'playerDone', slot: s }); }
      }
    }
    const everyoneDone = this.active > 0 && eligible.every((e, s) => !e || this.done[s]);
    if (everyoneDone || this.t >= this.spec.timeoutSec) {
      this.tired = !everyoneDone;
      this.phase = 'defeated';
      this.defeatT = 0;
      ev.push({ type: 'defeated', tired: this.tired });
    }
    return ev;
  }
}
