import { BOSS_APPROACH_M, BOSS_DEFEAT_SEC, BOSS_STOP_GAP_M, BossEncounter, type BossKind } from './boss';
import { MAX_PLAYERS } from './types';
import { HAZARDS, PICKUPS, SOFT_HAZARDS, generateTrack, type Entity, type Track, type TrackConfig } from './track';

export type Phase = 'lobby' | 'countdown' | 'running' | 'finished';

export interface SimConfig {
  readonly track: Partial<TrackConfig>;
  readonly baseSpeed: number;        // m/s no inicio
  readonly maxSpeed: number;         // m/s perto do castelo
  readonly lives: number;
  readonly maxLives: number;
  readonly invulnSec: number;        // apos tomar dano
  readonly downSec: number;          // "cansado" ao zerar as vidas
  readonly reviveInvulnSec: number;
  readonly starSec: number;
  readonly turboSec: number;
  readonly turboFactor: number;
  readonly countdownSec: number;
  readonly autoStartSec: number;     // lobby -> countdown apos a ultima entrada
  readonly finishHoldSec: number;    // tela de vitoria antes de voltar ao lobby
  readonly gravity: number;
  readonly jumpVelocity: number;
  readonly standHeight: number;
  readonly crouchHeight: number;
  readonly playerRadius: number;     // em fracao da largura da pista
  readonly playerDepth: number;      // m
  readonly obstaclePoints: number;
  readonly coinPoints: number;
  readonly heartPoints: number;
  readonly starPoints: number;
  readonly lifeBonus: number;
  readonly perfectBonus: number;
  readonly teamCoinSteps: readonly number[];
  readonly teamBonus: number;
  readonly comboStep: number;        // obstaculos por nivel de multiplicador
  readonly maxMultiplier: number;
  readonly bossStepPoints: number;   // por passo do chefe concluido
  readonly bossClearPoints: number;  // ao terminar toda a sequencia
  readonly bossTeamPoints: number;   // bonus de equipe quando todos vencem (sem o chefe cansar)
}

export const DEFAULT_SIM: SimConfig = {
  track: {}, baseSpeed: 11, maxSpeed: 17, lives: 3, maxLives: 5, invulnSec: 1.5, downSec: 3, reviveInvulnSec: 2,
  starSec: 5, turboSec: 2.5, turboFactor: 1.35, countdownSec: 3, autoStartSec: 6, finishHoldSec: 12,
  gravity: 22, jumpVelocity: 8.5, standHeight: 1.2, crouchHeight: 0.7, playerRadius: 0.035, playerDepth: 0.4,
  obstaclePoints: 5, coinPoints: 10, heartPoints: 20, starPoints: 25, lifeBonus: 50, perfectBonus: 100,
  teamCoinSteps: [20, 50, 90], teamBonus: 25, comboStep: 5, maxMultiplier: 4,
  bossStepPoints: 40, bossClearPoints: 100, bossTeamPoints: 60,
};

export interface PlayerInput {
  readonly present: boolean;
  readonly x: number;          // 0..1 na pista
  readonly jumpStart: boolean;
  readonly crouching: boolean;
  /** movimentos de braco/perna ativos (mascara de moves.ts); usados nos encontros com chefes */
  readonly moves?: number;
}

export const NO_INPUT: PlayerInput = { present: false, x: 0.5, jumpStart: false, crouching: false };

export interface PlayerState {
  readonly slot: number;
  joined: boolean;
  away: boolean;             // fora do quadro: invulneravel e sem pontuar
  x: number;
  y: number;
  vy: number;
  crouching: boolean;
  lives: number;
  score: number;
  coins: number;
  combo: number;
  multiplier: number;
  hits: number;
  passed: number;
  invulnT: number;
  downT: number;
  starT: number;
  stumbleT: number;          // animacao curta apos bater
  jumpsDone: number;
}

export type SimEvent =
  | { type: 'joined'; slot: number }
  | { type: 'left'; slot: number }
  | { type: 'countdown'; value: number }
  | { type: 'start' }
  | { type: 'jump'; slot: number }
  | { type: 'land'; slot: number }
  | { type: 'hit'; slot: number; kind: Entity['kind'] }
  | { type: 'splash'; slot: number }
  | { type: 'coin'; slot: number; points: number }
  | { type: 'heart'; slot: number }
  | { type: 'star'; slot: number }
  | { type: 'turbo' }
  | { type: 'passed'; slot: number; points: number }
  | { type: 'multiplier'; slot: number; value: number }
  | { type: 'down'; slot: number }
  | { type: 'revive'; slot: number }
  | { type: 'teamBonus'; step: number }
  | { type: 'milestone'; percent: number }
  | { type: 'finish'; ranking: readonly RankEntry[] }
  | { type: 'bossStart'; kind: BossKind }
  | { type: 'bossFight'; kind: BossKind }
  | { type: 'bossHit'; slot: number; step: number; total: number; kind: BossKind }
  | { type: 'bossPlayerDone'; slot: number }
  | { type: 'bossDefeated'; kind: BossKind; tired: boolean }
  | { type: 'lobby' };

export interface RankEntry {
  readonly slot: number;
  readonly score: number;
  readonly coins: number;
  readonly lives: number;
  readonly hits: number;
  readonly perfect: boolean;
  readonly place: number;
}

const MILESTONES = [25, 50, 75] as const;

export class GameSim {
  cfg: SimConfig;
  track: Track;
  phase: Phase = 'lobby';
  dist = 0;
  elapsed = 0;
  speed = 0;
  turboT = 0;
  teamCoins = 0;
  countdownValue = 0;
  phaseTime = 0;
  lobbyTimer = 0;
  ranking: readonly RankEntry[] = [];
  /** encontro com chefe em andamento (null fora dos encontros) */
  boss: BossEncounter | null = null;
  readonly players: PlayerState[];

  private seed: number;
  private readonly inputs: PlayerInput[];
  private readonly collected: Set<number>[];          // slot -> ids de pickups pegos
  private readonly hitGroups: Set<number>[];          // slot -> grupos em que bateu
  private readonly scoredGroups: Set<number>[];
  private readonly splashed: Set<number>[];
  private readonly turboTaken = new Set<number>();
  private readonly milestonesDone = new Set<number>();
  private teamStepsDone = 0;
  private lastCountdown = -1;
  private readonly bossesDone = new Set<number>();
  private ramping = false;

  constructor(cfg: Partial<SimConfig> = {}, seed = 1, track?: Track) {
    this.cfg = { ...DEFAULT_SIM, ...cfg };
    this.seed = seed;
    this.track = track ?? generateTrack({ ...this.cfg.track, seed });
    this.players = Array.from({ length: MAX_PLAYERS }, (_, i) => this.freshPlayer(i));
    this.inputs = Array.from({ length: MAX_PLAYERS }, () => NO_INPUT);
    this.collected = Array.from({ length: MAX_PLAYERS }, () => new Set<number>());
    this.hitGroups = Array.from({ length: MAX_PLAYERS }, () => new Set<number>());
    this.scoredGroups = Array.from({ length: MAX_PLAYERS }, () => new Set<number>());
    this.splashed = Array.from({ length: MAX_PLAYERS }, () => new Set<number>());
  }

  private freshPlayer(slot: number, joined = false): PlayerState {
    return {
      slot, joined, away: false, x: 0.5, y: 0, vy: 0, crouching: false, lives: this.cfg.lives, score: 0, coins: 0,
      combo: 0, multiplier: 1, hits: 0, passed: 0, invulnT: 0, downT: 0, starT: 0, stumbleT: 0, jumpsDone: 0,
    };
  }

  get joinedCount(): number { return this.players.filter((p) => p.joined).length; }
  get progress(): number { return Math.min(1, this.dist / this.track.config.length); }
  get activePlayers(): PlayerState[] { return this.players.filter((p) => p.joined); }

  /** Moeda/item ja coletado por todos os jogadores (o desenho some da pista). */
  isCollectedByAll(id: number): boolean {
    const joined = this.activePlayers;
    return joined.length > 0 && joined.every((p) => (this.collected[p.slot] as Set<number>).has(id));
  }

  /** Item que algum jogador ja pegou: o desenho some da pista assim que alguem coleta. */
  isCollectedByAny(id: number): boolean {
    return this.activePlayers.some((p) => (this.collected[p.slot] as Set<number>).has(id));
  }

  // ---------- controle externo ----------
  join(slot: number): SimEvent[] {
    const p = this.players[slot];
    if (!p || p.joined || this.phase !== 'lobby') return [];
    p.joined = true;
    p.x = this.inputs[slot]?.x ?? 0.5;
    this.lobbyTimer = 0;
    return [{ type: 'joined', slot }];
  }

  leave(slot: number): SimEvent[] {
    const p = this.players[slot];
    if (!p || !p.joined) return [];
    if (this.phase === 'lobby') {
      this.players[slot] = this.freshPlayer(slot, false);
      return [{ type: 'left', slot }];
    }
    this.inputs[slot] = { ...NO_INPUT, x: p.x }; // na rodada: parado e invulneravel (away)
    return [];
  }

  setInput(slot: number, input: PlayerInput): void {
    if (slot >= 0 && slot < MAX_PLAYERS) this.inputs[slot] = input;
  }

  /** Inicia a contagem regressiva (exige >= 1 jogador). */
  start(): SimEvent[] {
    if (this.phase !== 'lobby' || this.joinedCount === 0) return [];
    this.phase = 'countdown';
    this.phaseTime = 0;
    this.lastCountdown = -1;
    return [];
  }

  /** Remove todos os jogadores (so no lobby). */
  clearPlayers(): void {
    if (this.phase !== 'lobby') return;
    this.players.forEach((_, i) => { this.players[i] = this.freshPlayer(i, false); this.inputs[i] = NO_INPUT; });
    this.lobbyTimer = 0;
  }

  /** Troca a dificuldade (so no lobby): refaz a pista com a mesma semente e devolve as vidas iniciais. */
  applyDifficulty(patch: Partial<SimConfig>): boolean {
    if (this.phase !== 'lobby') return false;
    this.cfg = { ...DEFAULT_SIM, ...patch };
    this.track = generateTrack({ ...this.cfg.track, seed: this.seed });
    for (const p of this.players) p.lives = this.cfg.lives;
    return true;
  }

  /** Volta ao lobby mantendo os jogadores, com nova pista (semente + 1). */
  toLobby(): SimEvent[] {
    this.seed += 1;
    this.track = generateTrack({ ...this.cfg.track, seed: this.seed });
    const joined = this.players.map((p) => p.joined);
    this.players.forEach((_, i) => { this.players[i] = this.freshPlayer(i, joined[i] ?? false); });
    for (const s of [...this.collected, ...this.hitGroups, ...this.scoredGroups, ...this.splashed]) s.clear();
    this.turboTaken.clear();
    this.milestonesDone.clear();
    this.boss = null; this.bossesDone.clear(); this.ramping = false;
    this.dist = 0; this.elapsed = 0; this.speed = 0; this.turboT = 0; this.teamCoins = 0; this.teamStepsDone = 0;
    this.ranking = [];
    this.phase = 'lobby';
    this.phaseTime = 0;
    this.lobbyTimer = 0;
    return [{ type: 'lobby' }];
  }

  // ---------- passo de simulacao ----------
  update(dt: number): SimEvent[] {
    const ev: SimEvent[] = [];
    this.phaseTime += dt;
    switch (this.phase) {
      case 'lobby':
        this.updateLobby(dt, ev);
        break;
      case 'countdown':
        this.updateCountdown(ev);
        this.stepPlayers(dt, ev, false);
        break;
      case 'running':
        this.updateRunning(dt, ev);
        break;
      case 'finished':
        this.stepPlayers(dt, ev, false);
        if (this.phaseTime >= this.cfg.finishHoldSec) ev.push(...this.toLobby());
        break;
    }
    return ev;
  }

  private updateLobby(dt: number, ev: SimEvent[]): void {
    this.stepPlayers(dt, ev, false);
    if (this.joinedCount > 0) {
      this.lobbyTimer += dt;
      if (this.lobbyTimer >= this.cfg.autoStartSec) ev.push(...this.start());
    }
  }

  private updateCountdown(ev: SimEvent[]): void {
    const value = Math.ceil(this.cfg.countdownSec - this.phaseTime);
    this.countdownValue = Math.max(0, value);
    if (value !== this.lastCountdown && value > 0) { this.lastCountdown = value; ev.push({ type: 'countdown', value }); }
    if (this.phaseTime >= this.cfg.countdownSec) {
      this.phase = 'running';
      this.phaseTime = 0;
      this.countdownValue = 0;
      ev.push({ type: 'start' });
    }
  }

  private updateRunning(dt: number, ev: SimEvent[]): void {
    const prevDist = this.dist;
    this.turboT = Math.max(0, this.turboT - dt);
    const base = this.cfg.baseSpeed + (this.cfg.maxSpeed - this.cfg.baseSpeed) * this.progress;
    let target = base * (this.turboT > 0 ? this.cfg.turboFactor : 1);
    const boss = this.updateBoss(dt, ev);
    if (boss) target = boss.phase === 'approach' ? Math.min(target, Math.max(0, (boss.stopDist - this.dist) * 1.4)) : 0;
    if (this.ramping && !boss) { this.speed = Math.min(target, this.speed + 10 * dt); if (this.speed >= target) this.ramping = false; } else this.speed = target;
    this.dist = Math.min(this.track.config.length, this.dist + this.speed * dt);
    this.elapsed += dt;

    this.stepPlayers(dt, ev, true);
    this.collide(prevDist, this.dist, ev);
    this.scorePassed(ev);

    for (const m of MILESTONES) {
      if (this.progress * 100 >= m && !this.milestonesDone.has(m)) { this.milestonesDone.add(m); ev.push({ type: 'milestone', percent: m }); }
    }
    if (this.dist >= this.track.config.length) this.finish(ev);
  }

  /** Maquina de estados dos encontros: aproxima, luta (movimentos dos jogadores), comemora e libera a pista. */
  private updateBoss(dt: number, ev: SimEvent[]): BossEncounter | null {
    if (!this.boss) {
      const next = this.track.bosses.find((b) => !this.bossesDone.has(b.id));
      if (next && this.dist >= next.z - BOSS_STOP_GAP_M - BOSS_APPROACH_M) {
        this.boss = new BossEncounter(next, next.z - BOSS_STOP_GAP_M);
        ev.push({ type: 'bossStart', kind: next.kind });
      }
      return this.boss;
    }
    const b = this.boss;
    const kind = b.spec.kind;
    if (b.phase === 'approach' && b.stopDist - this.dist < 0.3) {
      this.dist = b.stopDist; this.speed = 0;
      for (const e of b.startFight()) if (e.type === 'fight') ev.push({ type: 'bossFight', kind });
    } else if (b.phase === 'fight') {
      const eligible = this.players.map((p) => this.canInteract(p));
      const moves = this.players.map((p) => this.inputs[p.slot]?.moves ?? 0);
      for (const e of b.stepFight(dt, eligible, moves)) {
        const p = 'slot' in e ? this.players[e.slot] : undefined;
        if (e.type === 'hit' && p) { p.score += this.cfg.bossStepPoints; ev.push({ type: 'bossHit', slot: e.slot, step: e.step, total: e.total, kind }); }
        else if (e.type === 'playerDone' && p) { p.score += this.cfg.bossClearPoints; ev.push({ type: 'bossPlayerDone', slot: e.slot }); }
        else if (e.type === 'defeated') {
          if (!e.tired) for (const q of this.activePlayers) q.score += this.cfg.bossTeamPoints;
          ev.push({ type: 'bossDefeated', kind, tired: e.tired });
        }
      }
    } else if (b.phase === 'defeated') {
      b.defeatT += dt;
      if (b.defeatT >= BOSS_DEFEAT_SEC) {
        this.bossesDone.add(b.spec.id);
        this.boss = null; this.ramping = true; this.speed = 0;
        return null;
      }
    }
    return this.boss;
  }

  private stepPlayers(dt: number, ev: SimEvent[], running: boolean): void {
    const c = this.cfg;
    for (const p of this.players) {
      if (!p.joined) continue;
      const input = this.inputs[p.slot] ?? NO_INPUT;
      p.invulnT = Math.max(0, p.invulnT - dt);
      p.starT = Math.max(0, p.starT - dt);
      p.stumbleT = Math.max(0, p.stumbleT - dt);

      p.away = !input.present;
      if (input.present) p.x = Math.min(1, Math.max(0, input.x));

      if (p.downT > 0) {
        p.downT -= dt;
        p.crouching = false;
        if (p.downT <= 0 && running) {
          p.downT = 0; p.lives = 1; p.invulnT = c.reviveInvulnSec;
          ev.push({ type: 'revive', slot: p.slot });
        }
        continue;
      }
      // agachar so no chao
      p.crouching = input.present && input.crouching && p.y === 0;
      if (input.jumpStart && input.present && p.y === 0 && !p.crouching) {
        p.vy = c.jumpVelocity; p.y = 0.0001; p.jumpsDone += 1;
        ev.push({ type: 'jump', slot: p.slot });
      }
      if (p.y > 0) {
        p.vy -= c.gravity * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) { p.y = 0; p.vy = 0; ev.push({ type: 'land', slot: p.slot }); }
      }
    }
  }

  private height(p: PlayerState): number {
    return p.crouching ? this.cfg.crouchHeight : this.cfg.standHeight;
  }

  private canInteract(p: PlayerState): boolean {
    return p.joined && !p.away && p.downT <= 0;
  }

  private overlapsLateral(p: PlayerState, e: Entity, extra = 0): boolean {
    const r = this.cfg.playerRadius + extra;
    return p.x >= e.x0 - r && p.x <= e.x1 + r;
  }

  private overlapsVertical(p: PlayerState, e: Entity): boolean {
    return p.y < e.yMax && p.y + this.height(p) > e.yMin;
  }

  private collide(from: number, to: number, ev: SimEvent[]): void {
    const half = this.cfg.playerDepth / 2;
    const lo = from - half;
    const hi = to + half;
    const ents = this.track.entities;
    // busca binaria do primeiro candidato (z + depth/2 >= lo)
    let a = 0;
    let b = ents.length;
    const maxDepth = 3.2;
    while (a < b) { const m = (a + b) >> 1; if ((ents[m] as Entity).z + maxDepth < lo) a = m + 1; else b = m; }

    for (let i = a; i < ents.length; i++) {
      const e = ents[i] as Entity;
      if (e.z - e.depth / 2 > hi) break;
      if (e.z + e.depth / 2 < lo) continue;
      for (const p of this.players) {
        if (!this.canInteract(p)) continue;
        if (HAZARDS.has(e.kind)) this.hazardHit(p, e, ev);
        else if (SOFT_HAZARDS.has(e.kind)) this.mudHit(p, e, ev);
        else if (PICKUPS.has(e.kind)) this.pickup(p, e, ev);
        else if (e.kind === 'turbo') this.turboHit(p, e, ev);
      }
    }
  }

  private hazardHit(p: PlayerState, e: Entity, ev: SimEvent[]): void {
    const hits = this.hitGroups[p.slot] as Set<number>;
    if (hits.has(e.group)) return;
    if (!this.overlapsLateral(p, e) || !this.overlapsVertical(p, e)) return;
    hits.add(e.group); // so conta uma vez por obstaculo, mesmo se protegido
    if (p.invulnT > 0 || p.starT > 0) return;
    p.lives -= 1;
    p.hits += 1;
    p.combo = 0;
    p.multiplier = 1;
    p.invulnT = this.cfg.invulnSec;
    p.stumbleT = 0.5;
    ev.push({ type: 'hit', slot: p.slot, kind: e.kind });
    if (p.lives <= 0) { p.lives = 0; p.downT = this.cfg.downSec; p.invulnT = 0; ev.push({ type: 'down', slot: p.slot }); }
  }

  private mudHit(p: PlayerState, e: Entity, ev: SimEvent[]): void {
    const seen = this.splashed[p.slot] as Set<number>;
    if (seen.has(e.group)) return;
    if (!this.overlapsLateral(p, e) || !this.overlapsVertical(p, e)) return;
    seen.add(e.group);
    (this.hitGroups[p.slot] as Set<number>).add(e.group); // nao conta como "passou limpo"
    p.combo = 0;
    p.multiplier = 1;
    ev.push({ type: 'splash', slot: p.slot });
  }

  private pickup(p: PlayerState, e: Entity, ev: SimEvent[]): void {
    const got = this.collected[p.slot] as Set<number>;
    if (got.has(e.id)) return;
    if (!this.overlapsLateral(p, e, 0.03) || !this.overlapsVertical(p, e)) return;
    got.add(e.id);
    const mult = p.multiplier;
    if (e.kind === 'coin') {
      const points = this.cfg.coinPoints * mult;
      p.score += points; p.coins += 1;
      ev.push({ type: 'coin', slot: p.slot, points });
      this.teamCoins += 1;
      this.checkTeamBonus(ev);
    } else if (e.kind === 'heart') {
      p.lives = Math.min(this.cfg.maxLives, p.lives + 1);
      p.score += this.cfg.heartPoints;
      ev.push({ type: 'heart', slot: p.slot });
    } else if (e.kind === 'star') {
      p.starT = this.cfg.starSec;
      p.score += this.cfg.starPoints;
      ev.push({ type: 'star', slot: p.slot });
    }
  }

  private turboHit(p: PlayerState, e: Entity, ev: SimEvent[]): void {
    if (this.turboTaken.has(e.id)) return;
    if (!this.overlapsLateral(p, e) || !this.overlapsVertical(p, e)) return;
    this.turboTaken.add(e.id);
    this.turboT = this.cfg.turboSec;
    ev.push({ type: 'turbo' });
  }

  private checkTeamBonus(ev: SimEvent[]): void {
    const steps = this.cfg.teamCoinSteps;
    while (this.teamStepsDone < steps.length && this.teamCoins >= (steps[this.teamStepsDone] as number)) {
      for (const p of this.activePlayers) p.score += this.cfg.teamBonus;
      ev.push({ type: 'teamBonus', step: this.teamStepsDone + 1 });
      this.teamStepsDone += 1;
    }
  }

  /** Pontua obstaculos ja ultrapassados sem bater (uma vez por grupo e por jogador). */
  private scorePassed(ev: SimEvent[]): void {
    const behind = this.dist - this.cfg.playerDepth / 2 - 0.2;
    const ents = this.track.entities;
    for (const e of ents) {
      if (e.z - e.depth / 2 > behind + 4) break; // sorted: nada mais adiante interessa
      if (!HAZARDS.has(e.kind) && !SOFT_HAZARDS.has(e.kind)) continue;
      const end = this.track.groupEnd.get(e.group) as number;
      if (end > behind) continue;
      for (const p of this.players) {
        if (!this.canInteract(p)) continue;
        const scored = this.scoredGroups[p.slot] as Set<number>;
        if (scored.has(e.group)) continue;
        scored.add(e.group);
        if ((this.hitGroups[p.slot] as Set<number>).has(e.group)) continue;
        const points = this.cfg.obstaclePoints * p.multiplier;
        p.score += points; p.passed += 1; p.combo += 1;
        ev.push({ type: 'passed', slot: p.slot, points });
        const mult = Math.min(this.cfg.maxMultiplier, 1 + Math.floor(p.combo / this.cfg.comboStep));
        if (mult !== p.multiplier) { p.multiplier = mult; ev.push({ type: 'multiplier', slot: p.slot, value: mult }); }
      }
    }
  }

  private finish(ev: SimEvent[]): void {
    for (const p of this.activePlayers) {
      if (p.away) continue;
      p.score += p.lives * this.cfg.lifeBonus;
      if (p.hits === 0) p.score += this.cfg.perfectBonus;
    }
    const sorted = [...this.activePlayers].sort((a, b) => b.score - a.score || b.coins - a.coins || b.lives - a.lives || a.slot - b.slot);
    this.ranking = sorted.map((p, i) => ({
      slot: p.slot, score: p.score, coins: p.coins, lives: p.lives, hits: p.hits, perfect: p.hits === 0, place: i + 1,
    }));
    this.phase = 'finished';
    this.phaseTime = 0;
    this.speed = 0;
    ev.push({ type: 'finish', ranking: this.ranking });
  }
}
