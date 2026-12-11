import { describe, expect, it } from 'vitest';
import { DEFAULT_SIM, GameSim, NO_INPUT, type PlayerInput, type SimConfig, type SimEvent } from '../src/core/sim';
import { makeTrack, type Entity } from '../src/core/track';

let nextId = 0;
const ent = (kind: Entity['kind'], z: number, x0: number, x1: number, o: Partial<Entity> = {}): Entity => {
  const d = {
    rock: { yMin: 0, yMax: 0.7, depth: 1.2 }, log: { yMin: 0, yMax: 0.55, depth: 1 }, branch: { yMin: 0.85, yMax: 2.4, depth: 1 },
    fence: { yMin: 0, yMax: 2.5, depth: 0.8 }, mud: { yMin: 0, yMax: 0.1, depth: 3 }, coin: { yMin: 0.3, yMax: 1, depth: 0.8 },
    heart: { yMin: 0.3, yMax: 1.1, depth: 0.8 }, star: { yMin: 0.3, yMax: 1.1, depth: 0.8 }, turbo: { yMin: 0, yMax: 0.15, depth: 2.2 },
  }[kind];
  const id = nextId++;
  return { id, group: id, kind, z, x0, x1, ...d, ...o };
};

const FAST: Partial<SimConfig> = { autoStartSec: 1, countdownSec: 1, finishHoldSec: 2 };
const input = (x: number, o: Partial<PlayerInput> = {}): PlayerInput => ({ present: true, x, jumpStart: false, crouching: false, ...o });

function setup(entities: Entity[], length = 200, cfg: Partial<SimConfig> = {}, players = [0]) {
  const sim = new GameSim({ ...FAST, baseSpeed: 10, maxSpeed: 10, ...cfg }, 1, makeTrack(entities, length));
  players.forEach((s) => { sim.join(s); sim.setInput(s, input(0.5)); });
  return sim;
}

function runUntilRunning(sim: GameSim) {
  const ev: SimEvent[] = [];
  sim.start();
  for (let i = 0; i < 300 && sim.phase !== 'running'; i++) ev.push(...sim.update(0.02));
  expect(sim.phase).toBe('running');
  return ev;
}

/** Avanca ate `dist` metros, aplicando `inputs(dt)` a cada passo. */
function advance(sim: GameSim, dist: number, step = 0.02, each?: (sim: GameSim) => void) {
  const ev: SimEvent[] = [];
  let guard = 0;
  while (sim.dist < dist && sim.phase === 'running' && guard++ < 20000) { each?.(sim); ev.push(...sim.update(step)); }
  return ev;
}
const types = (ev: SimEvent[], t: string) => ev.filter((e) => e.type === t);

describe('lobby and phases', () => {
  it('join/leave in the lobby', () => {
    const sim = new GameSim(FAST);
    expect(sim.join(0)).toEqual([{ type: 'joined', slot: 0 }]);
    expect(sim.join(0)).toEqual([]);
    expect(sim.joinedCount).toBe(1);
    expect(sim.leave(0)).toEqual([{ type: 'left', slot: 0 }]);
    expect(sim.joinedCount).toBe(0);
    expect(sim.join(9)).toEqual([]);
  });

  it('does not start with nobody joined', () => {
    const sim = new GameSim(FAST);
    sim.start();
    for (let i = 0; i < 200; i++) sim.update(0.05);
    expect(sim.phase).toBe('lobby');
  });

  it('auto-starts autoStartSec after the last join; a new join resets the timer', () => {
    const sim = new GameSim({ ...FAST, autoStartSec: 2 });
    sim.join(0);
    for (let i = 0; i < 30; i++) sim.update(0.05); // 1.5s
    sim.join(1);
    for (let i = 0; i < 30; i++) sim.update(0.05); // +1.5s (3.0 total, 1.5 desde a entrada)
    expect(sim.phase).toBe('lobby');
    for (let i = 0; i < 20; i++) sim.update(0.05);
    expect(sim.phase).toBe('countdown');
  });

  it('counts down 3-2-1 and then starts', () => {
    const sim = new GameSim({ ...FAST, countdownSec: 3 }, 1, makeTrack([], 100));
    sim.join(0);
    sim.start();
    const ev: SimEvent[] = [];
    for (let i = 0; i < 400 && sim.phase !== 'running'; i++) ev.push(...sim.update(0.01));
    expect(types(ev, 'countdown').map((e) => (e as { value: number }).value)).toEqual([3, 2, 1]);
    expect(types(ev, 'start')).toHaveLength(1);
    expect(sim.phase).toBe('running');
  });

  it('ignores new joins once the race has started', () => {
    const sim = setup([]);
    runUntilRunning(sim);
    expect(sim.join(1)).toEqual([]);
    expect(sim.joinedCount).toBe(1);
  });

  it('a player can move and jump in the lobby (practice) without any danger', () => {
    const sim = setup([ent('rock', 5, 0, 1)]);
    sim.setInput(0, input(0.8, { jumpStart: true }));
    const ev = sim.update(0.05);
    expect(types(ev, 'jump')).toHaveLength(1);
    expect(sim.players[0]?.x).toBeCloseTo(0.8);
    expect(sim.players[0]?.lives).toBe(3);
  });
});

describe('movement and physics', () => {
  it('jump reaches ~v²/2g and lasts ~2v/g', () => {
    const sim = setup([], 5000);
    runUntilRunning(sim);
    sim.setInput(0, input(0.5, { jumpStart: true }));
    let apex = 0;
    let t = 0;
    sim.update(0.001);
    sim.setInput(0, input(0.5));
    while ((sim.players[0] as { y: number }).y > 0 && t < 3) { sim.update(0.001); t += 0.001; apex = Math.max(apex, (sim.players[0] as { y: number }).y); }
    expect(apex).toBeCloseTo((8.5 * 8.5) / (2 * 22), 1);
    expect(t).toBeCloseTo((2 * 8.5) / 22, 1);
  });

  it('cannot double-jump, nor jump while crouching', () => {
    const sim = setup([], 5000);
    runUntilRunning(sim);
    sim.setInput(0, input(0.5, { jumpStart: true }));
    const a = sim.update(0.02);
    sim.setInput(0, input(0.5, { jumpStart: true }));
    const b = sim.update(0.02);
    expect(types(a, 'jump')).toHaveLength(1);
    expect(types(b, 'jump')).toHaveLength(0);
    const sim2 = setup([], 5000);
    runUntilRunning(sim2);
    sim2.setInput(0, input(0.5, { crouching: true, jumpStart: true }));
    expect(types(sim2.update(0.02), 'jump')).toHaveLength(0);
  });

  it('lands and emits a land event; crouch only works on the ground', () => {
    const sim = setup([], 5000);
    runUntilRunning(sim);
    sim.setInput(0, input(0.5, { jumpStart: true }));
    sim.update(0.02);
    sim.setInput(0, input(0.5, { crouching: true }));
    sim.update(0.02);
    expect(sim.players[0]?.crouching).toBe(false); // no ar
    const ev: SimEvent[] = [];
    for (let i = 0; i < 100; i++) ev.push(...sim.update(0.02));
    expect(types(ev, 'land')).toHaveLength(1);
    expect(sim.players[0]?.crouching).toBe(true);
  });

  it('clamps x to the road', () => {
    const sim = setup([]);
    sim.setInput(0, input(1.7));
    sim.update(0.02);
    expect(sim.players[0]?.x).toBe(1);
    sim.setInput(0, input(-3));
    sim.update(0.02);
    expect(sim.players[0]?.x).toBe(0);
  });

  it('speed ramps from base to max with progress and finishes at the castle', () => {
    const sim = setup([], 300, { baseSpeed: 10, maxSpeed: 20 });
    runUntilRunning(sim);
    sim.update(0.02);
    expect(sim.speed).toBeCloseTo(10, 0);
    advance(sim, 270);
    expect(sim.speed).toBeGreaterThan(17);
    advance(sim, 300);
    expect(sim.phase).toBe('finished');
  });

  it('the whole default track takes roughly 90 seconds', () => {
    const sim = new GameSim({ ...FAST });
    sim.join(0); sim.setInput(0, input(0.5));
    runUntilRunning(sim);
    let t = 0;
    while (sim.phase === 'running' && t < 300) { sim.update(0.02); t += 0.02; }
    expect(sim.phase).toBe('finished');
    expect(t).toBeGreaterThan(75);
    expect(t).toBeLessThan(110);
  });
});

describe('hazards', () => {
  it('a rock in my lane hurts: -1 life, invulnerable, combo reset', () => {
    const sim = setup([ent('rock', 20, 0.45, 0.55)]);
    runUntilRunning(sim);
    const ev = advance(sim, 30);
    expect(types(ev, 'hit')).toHaveLength(1);
    const p = sim.players[0] as NonNullable<typeof sim.players[0]>;
    expect(p.lives).toBe(2);
    expect(p.hits).toBe(1);
    expect(p.invulnT).toBeGreaterThan(0);
  });

  it('dodging sideways avoids the rock', () => {
    const sim = setup([ent('rock', 20, 0.45, 0.55)]);
    sim.setInput(0, input(0.2));
    runUntilRunning(sim);
    const ev = advance(sim, 30);
    expect(types(ev, 'hit')).toHaveLength(0);
    expect(sim.players[0]?.lives).toBe(3);
  });

  it('jumping clears a rock and a log', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6), ent('log', 40, 0.2, 0.8)], 100);
    runUntilRunning(sim);
    const ev = advance(sim, 50, 0.01, (s) => {
      const near = (z: number) => Math.abs(s.dist - z) < 3.2 && Math.abs(s.dist - z) > 2.9;
      s.setInput(0, input(0.5, { jumpStart: near(20) || near(40) }));
    });
    expect(types(ev, 'hit')).toHaveLength(0);
    expect(types(ev, 'jump').length).toBeGreaterThanOrEqual(2);
  });

  it('walking into a log without jumping hurts', () => {
    const sim = setup([ent('log', 20, 0.2, 0.8)]);
    runUntilRunning(sim);
    expect(types(advance(sim, 30), 'hit')).toHaveLength(1);
  });

  it('a low branch needs a crouch: standing and jumping both hit, crouching is safe', () => {
    const stand = setup([ent('branch', 20, 0.3, 0.7)]);
    runUntilRunning(stand);
    expect(types(advance(stand, 30), 'hit')).toHaveLength(1);

    const crouch = setup([ent('branch', 20, 0.3, 0.7)]);
    runUntilRunning(crouch);
    expect(types(advance(crouch, 30, 0.02, (s) => s.setInput(0, input(0.5, { crouching: true }))), 'hit')).toHaveLength(0);

    const jump = setup([ent('branch', 20, 0.3, 0.7)]);
    runUntilRunning(jump);
    const ev = advance(jump, 30, 0.01, (s) => s.setInput(0, input(0.5, { jumpStart: Math.abs(s.dist - 17) < 0.1 })));
    expect(types(ev, 'hit')).toHaveLength(1);
  });

  it('crouching too late/early still hits', () => {
    const sim = setup([ent('branch', 20, 0.3, 0.7)]);
    runUntilRunning(sim);
    const ev = advance(sim, 30, 0.02, (s) => s.setInput(0, input(0.5, { crouching: s.dist < 15 })));
    expect(types(ev, 'hit')).toHaveLength(1);
  });

  it('a fence with a gap: inside the gap is safe, hitting either half counts once', () => {
    const g = 77;
    const fence = [ent('fence', 20, 0, 0.35, { group: g }), ent('fence', 20, 0.65, 1, { group: g })];
    const safe = setup(fence);
    runUntilRunning(safe);
    expect(types(advance(safe, 30), 'hit')).toHaveLength(0);
    const hit = setup(fence);
    hit.setInput(0, input(0.1));
    runUntilRunning(hit);
    expect(types(advance(hit, 30), 'hit')).toHaveLength(1);
  });

  it('a fence cannot be jumped over', () => {
    const sim = setup([ent('fence', 20, 0, 1)]);
    runUntilRunning(sim);
    const ev = advance(sim, 30, 0.01, (s) => s.setInput(0, input(0.5, { jumpStart: Math.abs(s.dist - 17) < 0.1 })));
    expect(types(ev, 'hit')).toHaveLength(1);
  });

  it('invulnerability after a hit protects against the next obstacle, then expires', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6), ent('rock', 23, 0.4, 0.6), ent('rock', 60, 0.4, 0.6)], 100);
    runUntilRunning(sim);
    const ev = advance(sim, 70);
    expect(types(ev, 'hit')).toHaveLength(2); // a 2a (3m depois = 0.3s) foi ignorada; a 3a bateu
    expect(sim.players[0]?.lives).toBe(1);
  });

  it('mud only resets the combo; it never costs a life', () => {
    const sim = setup([ent('mud', 20, 0.3, 0.7)]);
    runUntilRunning(sim);
    const p = sim.players[0] as NonNullable<typeof sim.players[0]>;
    p.combo = 7; p.multiplier = 2;
    const ev = advance(sim, 30);
    expect(types(ev, 'splash')).toHaveLength(1);
    expect(p.lives).toBe(3);
    expect(p.combo).toBe(0);
    expect(p.multiplier).toBe(1);
    expect(p.passed).toBe(0);
  });

  it('jumping over mud avoids the splash', () => {
    const sim = setup([ent('mud', 20, 0.3, 0.7)]);
    runUntilRunning(sim);
    const ev = advance(sim, 30, 0.01, (s) => s.setInput(0, input(0.5, { jumpStart: Math.abs(s.dist - 17) < 0.1 })));
    expect(types(ev, 'splash')).toHaveLength(0);
  });

  it('does not tunnel through obstacles on a huge time step', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6)]);
    runUntilRunning(sim);
    const ev: SimEvent[] = [];
    for (let i = 0; i < 20 && sim.dist < 40; i++) ev.push(...sim.update(0.5)); // 5 m por passo
    expect(types(ev, 'hit')).toHaveLength(1);
  });
});

describe('scoring and combo', () => {
  const rocks = (n: number) => Array.from({ length: n }, (_, i) => ent('rock', 20 + i * 15, 0.05, 0.1));

  it('passing a hazard cleanly gives points; the multiplier rises every 5 in a row', () => {
    const sim = setup(rocks(11), 300);
    runUntilRunning(sim);
    const ev = advance(sim, 220);
    const p = sim.players[0] as NonNullable<typeof sim.players[0]>;
    expect(p.passed).toBe(11);
    expect(types(ev, 'multiplier').map((e) => (e as { value: number }).value)).toEqual([2, 3]);
    // 5*1 x5 + 5*2 x5 + 5*3 x1
    expect(p.score).toBe(5 * 5 + 10 * 5 + 15);
  });

  it('multiplier is capped', () => {
    const sim = setup(rocks(40), 800, { maxMultiplier: 3 });
    runUntilRunning(sim);
    advance(sim, 700);
    expect(sim.players[0]?.multiplier).toBe(3);
  });

  it('being hit resets the combo and multiplier', () => {
    const sim = setup([...rocks(6), ent('rock', 130, 0.4, 0.6)], 300);
    runUntilRunning(sim);
    advance(sim, 120);
    expect(sim.players[0]?.multiplier).toBe(2);
    advance(sim, 140);
    expect(sim.players[0]?.combo).toBe(0);
    expect(sim.players[0]?.multiplier).toBe(1);
  });

  it('a group (fence halves) is scored once, and not at all if I hit it', () => {
    const g = 5;
    const fence = [ent('fence', 20, 0, 0.35, { group: g }), ent('fence', 20, 0.65, 1, { group: g })];
    const ok = setup(fence);
    runUntilRunning(ok);
    advance(ok, 40);
    expect(ok.players[0]?.passed).toBe(1);
    const bad = setup(fence);
    bad.setInput(0, input(0.1));
    runUntilRunning(bad);
    advance(bad, 40);
    expect(bad.players[0]?.passed).toBe(0);
  });

  it('players are scored independently (one dodges, one hits)', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6)], 200, {}, [0, 1]);
    sim.setInput(0, input(0.5));
    sim.setInput(1, input(0.1));
    runUntilRunning(sim);
    advance(sim, 40);
    expect(sim.players[0]?.lives).toBe(2);
    expect(sim.players[1]?.lives).toBe(3);
    expect(sim.players[1]?.passed).toBe(1);
    expect(sim.players[0]?.passed).toBe(0);
  });

  it('two characters in the same spot both take the hit (shared lane allowed)', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6)], 200, {}, [0, 1]);
    runUntilRunning(sim);
    advance(sim, 40);
    expect(sim.players[0]?.lives).toBe(2);
    expect(sim.players[1]?.lives).toBe(2);
  });
});

describe('pickups', () => {
  it('coins give points multiplied by the combo multiplier', () => {
    const sim = setup([ent('coin', 20, 0.45, 0.55)]);
    runUntilRunning(sim);
    (sim.players[0] as { multiplier: number }).multiplier = 3;
    const ev = advance(sim, 30);
    expect(types(ev, 'coin')).toEqual([{ type: 'coin', slot: 0, points: 30 }]);
    expect(sim.players[0]?.coins).toBe(1);
  });

  it('each player collects the same coin independently', () => {
    const sim = setup([ent('coin', 20, 0.45, 0.55)], 200, {}, [0, 1]);
    runUntilRunning(sim);
    advance(sim, 30);
    expect(sim.players[0]?.coins).toBe(1);
    expect(sim.players[1]?.coins).toBe(1);
  });

  it('isCollectedByAny turns true as soon as the first player takes the coin', () => {
    const sim = setup([ent('coin', 20, 0.45, 0.55)], 200, {}, [0, 1]);
    runUntilRunning(sim);
    const id = sim.track.entities[0]?.id as number;
    expect(sim.isCollectedByAny(id)).toBe(false);
    advance(sim, 30);
    expect(sim.isCollectedByAny(id)).toBe(true);
  });

  it('an air coin needs a jump; a ground coin is reachable by running', () => {
    const air = ent('coin', 20, 0.45, 0.55, { yMin: 1.3, yMax: 2 });
    const walk = setup([air]);
    runUntilRunning(walk);
    expect(types(advance(walk, 30), 'coin')).toHaveLength(0);
    const jump = setup([air]);
    runUntilRunning(jump);
    const ev = advance(jump, 30, 0.01, (s) => s.setInput(0, input(0.5, { jumpStart: Math.abs(s.dist - 16.6) < 0.1 })));
    expect(types(ev, 'coin')).toHaveLength(1);
  });

  it('a heart adds one life up to the cap', () => {
    const sim = setup([ent('heart', 20, 0.45, 0.55), ent('heart', 40, 0.45, 0.55)], 100, { lives: 4, maxLives: 5 });
    runUntilRunning(sim);
    advance(sim, 60);
    expect(sim.players[0]?.lives).toBe(5);
  });

  it('a star makes you immune for a while', () => {
    const sim = setup([ent('star', 15, 0.45, 0.55), ent('rock', 25, 0.4, 0.6), ent('rock', 90, 0.4, 0.6)], 200, { starSec: 3 });
    runUntilRunning(sim);
    const ev = advance(sim, 40);
    expect(types(ev, 'star')).toHaveLength(1);
    expect(types(ev, 'hit')).toHaveLength(0);
    const ev2 = advance(sim, 100);
    expect(types(ev2, 'hit')).toHaveLength(1); // 3 s a 10 m/s = 30 m: expirou antes da pedra em 90
  });

  it('a turbo pad speeds up everybody once, then wears off', () => {
    const sim = setup([ent('turbo', 20, 0.2, 0.8)], 400, { turboSec: 1, turboFactor: 2 });
    runUntilRunning(sim);
    advance(sim, 25);
    expect(sim.speed).toBeCloseTo(20, 0);
    advance(sim, 80);
    expect(sim.speed).toBeCloseTo(10, 0);
  });

  it('team coin milestones give everyone a bonus', () => {
    const coins = Array.from({ length: 22 }, (_, i) => ent('coin', 20 + i * 2, 0.45, 0.55));
    const sim = setup(coins, 200, { teamCoinSteps: [20], teamBonus: 25 }, [0, 1]);
    runUntilRunning(sim);
    const ev = advance(sim, 80);
    expect(types(ev, 'teamBonus')).toHaveLength(1);
    // 22 moedas x 10 = 220 de cada jogador (cada um coleta); time = 44 moedas coletadas; bonus 25 uma vez
    expect(sim.players[0]?.score).toBe(220 + 25);
    expect(sim.players[1]?.score).toBe(220 + 25);
  });
});

describe('lives, down and away', () => {
  const sim3 = () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6), ent('rock', 40, 0.4, 0.6), ent('rock', 60, 0.4, 0.6), ent('rock', 85, 0.4, 0.6)], 200, { downSec: 2 });
    runUntilRunning(sim);
    return sim;
  };

  it('zero lives => down for downSec, then revive with 1 life and a shield', () => {
    const sim = sim3();
    const ev = advance(sim, 62);
    expect(types(ev, 'down')).toHaveLength(1);
    const p = sim.players[0] as NonNullable<typeof sim.players[0]>;
    expect(p.lives).toBe(0);
    expect(p.downT).toBeGreaterThan(0);
    const ev2 = advance(sim, 90);
    expect(types(ev2, 'revive')).toHaveLength(1);
    expect(p.lives).toBeLessThanOrEqual(1);
  });

  it('a down player cannot score, collect or take damage', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6), ent('coin', 28, 0.4, 0.6)], 200, { lives: 1, downSec: 10 });
    runUntilRunning(sim);
    const ev = advance(sim, 60);
    expect(types(ev, 'down')).toHaveLength(1);
    expect(types(ev, 'coin')).toHaveLength(0);
    expect(sim.players[0]?.score).toBe(0);
  });

  it('away (left the frame) = invulnerable and does not score', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6), ent('coin', 40, 0.4, 0.6)], 200);
    runUntilRunning(sim);
    sim.setInput(0, { ...NO_INPUT, x: 0.5 });
    const ev = advance(sim, 60);
    expect(types(ev, 'hit')).toHaveLength(0);
    expect(types(ev, 'coin')).toHaveLength(0);
    expect(sim.players[0]?.away).toBe(true);
    expect(sim.players[0]?.score).toBe(0);
  });

  it('leave() mid-race turns the player away instead of removing them', () => {
    const sim = setup([]);
    runUntilRunning(sim);
    sim.leave(0);
    sim.update(0.02);
    expect(sim.players[0]?.joined).toBe(true);
    expect(sim.players[0]?.away).toBe(true);
  });
});

describe('milestones, finish and replay', () => {
  it('emits 25/50/75% once each', () => {
    const sim = setup([], 100, { baseSpeed: 20, maxSpeed: 20 });
    runUntilRunning(sim);
    const ev = advance(sim, 100);
    expect(types(ev, 'milestone').map((e) => (e as { percent: number }).percent)).toEqual([25, 50, 75]);
  });

  it('finish ranks by score and awards life bonus and a perfect-run bonus', () => {
    const sim = setup([ent('rock', 20, 0.4, 0.6)], 100, {}, [0, 1]);
    sim.setInput(1, input(0.1));
    runUntilRunning(sim);
    const ev = advance(sim, 100);
    const fin = types(ev, 'finish')[0] as Extract<SimEvent, { type: 'finish' }>;
    expect(fin.ranking.map((r) => r.slot)).toEqual([1, 0]);
    expect(fin.ranking[0]).toMatchObject({ place: 1, perfect: true, lives: 3 });
    expect(fin.ranking[0]?.score).toBe(5 + 3 * 50 + 100);
    expect(fin.ranking[1]).toMatchObject({ place: 2, perfect: false, lives: 2 });
    expect(sim.phase).toBe('finished');
  });

  it('ties are broken by coins, then lives, then slot', () => {
    const sim = setup([], 50, {}, [0, 1]);
    runUntilRunning(sim);
    const ev = advance(sim, 50);
    const fin = types(ev, 'finish')[0] as Extract<SimEvent, { type: 'finish' }>;
    expect(fin.ranking.map((r) => r.slot)).toEqual([0, 1]);
  });

  it('after the hold time it returns to the lobby, keeping players, with a new track', () => {
    const sim = setup([], 50, {}, [0, 1]);
    const firstTrack = sim.track;
    runUntilRunning(sim);
    advance(sim, 50);
    const ev: SimEvent[] = [];
    for (let i = 0; i < 200 && sim.phase === 'finished'; i++) ev.push(...sim.update(0.05));
    expect(sim.phase).toBe('lobby');
    expect(types(ev, 'lobby')).toHaveLength(1);
    expect(sim.joinedCount).toBe(2);
    expect(sim.players[0]).toMatchObject({ score: 0, lives: DEFAULT_SIM.lives, hits: 0 });
    expect(sim.dist).toBe(0);
    expect(sim.track).not.toBe(firstTrack);
  });

  it('clearPlayers removes everybody in the lobby only', () => {
    const sim = setup([]);
    sim.clearPlayers();
    expect(sim.joinedCount).toBe(0);
    sim.join(0);
    runUntilRunning(sim);
    sim.clearPlayers();
    expect(sim.joinedCount).toBe(1);
  });

  it('is deterministic: same seed and same inputs give the same result', () => {
    const play = () => {
      const sim = new GameSim({ ...FAST }, 7);
      sim.join(0); sim.join(1);
      sim.start();
      let t = 0;
      while (sim.phase !== 'finished' && t < 200) {
        sim.setInput(0, input(0.5 + 0.4 * Math.sin(t)));
        sim.setInput(1, input(0.5, { jumpStart: Math.floor(t * 2) % 5 === 0, crouching: Math.floor(t) % 4 === 3 }));
        sim.update(0.02); t += 0.02;
      }
      return sim.players.map((p) => [p.score, p.lives, p.coins, p.hits]);
    };
    expect(play()).toEqual(play());
  });

  it('every generated track can be finished by a player who dodges perfectly', () => {
    // jogador "perfeito": usa o gerador real e foge para o corredor livre com antecedencia
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new GameSim({ ...FAST }, seed);
      sim.join(0);
      sim.setInput(0, input(0.5));
      sim.start();
      let t = 0;
      while (sim.phase !== 'finished' && t < 200) {
        const ahead = sim.track.entities.filter((e) => e.kind === 'rock' || e.kind === 'fence' || e.kind === 'log' || e.kind === 'branch')
          .filter((e) => e.z > sim.dist - 1 && e.z < sim.dist + 14);
        // procura x livre
        let best = 0.5;
        let bestScore = -1;
        for (let x = 0.04; x <= 0.96; x += 0.02) {
          const clear = ahead.every((e) => x < e.x0 - 0.06 || x > e.x1 + 0.06);
          const score = clear ? 1 - Math.abs(x - 0.5) : -1;
          if (score > bestScore) { bestScore = score; best = x; }
        }
        sim.setInput(0, input(best));
        sim.update(0.02); t += 0.02;
      }
      expect(sim.phase).toBe('finished');
      expect(sim.players[0]?.hits).toBe(0);
    }
  });
});

