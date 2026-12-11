import { describe, expect, it } from 'vitest';
import { BOSS_PLANS } from '../src/core/difficulty';
import { BossEncounter, makeSteps, planBosses, type BossSpec } from '../src/core/boss';
import { MOVE, MoveDetector, hasMoves, idsOf, maskOf } from '../src/core/moves';
import { Rng } from '../src/core/rng';
import { DEFAULT_SIM, GameSim, type SimConfig, type SimEvent } from '../src/core/sim';
import { generateTrack, makeTrack } from '../src/core/track';
import { personFrom } from '../src/core/synthetic';
import type { Keypoint, Person } from '../src/core/types';
import { KP } from '../src/core/types';

const DT = 1 / 30;

function withKp(edit: (kp: Keypoint[]) => void): Person {
  const p = personFrom(1, { cx: 0.5 });
  const kp = p.kp.map((k) => [...k] as unknown as Keypoint);
  edit(kp);
  return { ...p, kp };
}
const set = (kp: Keypoint[], i: number, x: number, y: number) => { kp[i] = [x, y, 0.95]; };
/** roda a deteccao por `sec` segundos com uma funcao que gera a pose a cada quadro */
function run(det: MoveDetector, sec: number, pose: (t: number) => Person, flip = true) {
  let m = 0;
  for (let t = 0; t < sec; t += DT) m = det.update(pose(t), DT, flip);
  return m;
}

describe('MoveDetector', () => {
  const stand = () => personFrom(1, { cx: 0.5 });

  it('em pe parado nao ativa nada', () => {
    expect(run(new MoveDetector(), 2, stand)).toBe(0);
  });

  it('braco levantado vale; o lado e o da TV (espelho)', () => {
    // o corpo sintetico poe o ombro "right" em x maior (cx + sw); com o espelho ligado ele aparece a ESQUERDA da TV
    const rightUp = () => withKp((kp) => set(kp, KP.rightWrist, 0.56, 0.2));
    expect(idsOf(run(new MoveDetector(), 0.5, rightUp))).toEqual(['armL']);
    // sem espelho, o mesmo braco aparece a direita
    expect(idsOf(run(new MoveDetector(), 0.5, rightUp, false))).toEqual(['armR']);
    const leftUp = () => withKp((kp) => set(kp, KP.leftWrist, 0.44, 0.2));
    expect(idsOf(run(new MoveDetector(), 0.5, leftUp))).toEqual(['armR']);
  });

  it('balancar o braco na altura do ombro tambem vale', () => {
    const wave = (t: number) => withKp((kp) => set(kp, KP.rightWrist, 0.56 + 0.06 * Math.sin(t * 14), 0.4));
    expect(idsOf(run(new MoveDetector(), 1.2, wave))).toContain('armL');
  });

  it('braco parado abaixado ou na altura do ombro sem balancar nao vale', () => {
    const still = () => withKp((kp) => set(kp, KP.rightWrist, 0.58, 0.4));
    expect(run(new MoveDetector(), 1.5, still)).toBe(0);
  });

  it('joelho levantado vale so da perna levantada; agachar nao conta', () => {
    const knee = () => withKp((kp) => set(kp, KP.rightKnee, 0.535, 0.56));
    expect(idsOf(run(new MoveDetector(), 0.5, knee))).toEqual(['legL']);
    const squat = () => withKp((kp) => { set(kp, KP.leftKnee, 0.5, 0.58); set(kp, KP.rightKnee, 0.5, 0.58); });
    expect(run(new MoveDetector(), 0.5, squat)).toBe(0);
  });

  it('combinacao: braco e perna ao mesmo tempo; o movimento "segura" um instante e depois apaga', () => {
    const combo = () => withKp((kp) => { set(kp, KP.rightWrist, 0.56, 0.2); set(kp, KP.rightKnee, 0.535, 0.56); });
    const det = new MoveDetector();
    const m = run(det, 0.5, combo);
    expect(hasMoves(m, maskOf('armL', 'legL'))).toBe(true);
    expect(run(det, 1, stand)).toBe(0);
  });

  it('sem pessoa ou sem tronco: nada, sem erro', () => {
    const det = new MoveDetector();
    expect(det.update(null, DT, true)).toBe(0);
    const nokp = withKp((kp) => { kp.forEach((_, i) => { kp[i] = [0, 0, 0]; }); });
    expect(det.update(nokp, DT, true)).toBe(0);
  });
});

describe('planBosses', () => {
  it('gera meio e fim com as quantidades de passos do nivel, e a combinacao no ultimo passo do chefe final', () => {
    for (const id of ['kids', 'easy', 'normal'] as const) {
      const plan = BOSS_PLANS[id];
      const bosses = planBosses(1000, 55, plan, new Rng(5));
      expect(bosses.map((b) => b.kind)).toEqual(['mid', 'final']);
      expect(bosses[0]?.steps).toHaveLength(plan.midSteps);
      expect(bosses[1]?.steps).toHaveLength(plan.finalSteps);
      expect(bosses[0]!.z).toBe(500);
      expect(bosses[1]!.z).toBeGreaterThan(900);
      const last = bosses[1]!.steps.at(-1)!.need;
      const bits = idsOf(last).length;
      expect(bits).toBe(plan.combosFrom === 'never' ? 1 : 2);
    }
  });

  it('nao repete o mesmo passo duas vezes seguidas e respeita o conjunto de movimentos', () => {
    const steps = makeSteps(12, { ...BOSS_PLANS.kids }, new Rng(2), false);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!.need).not.toBe(steps[i - 1]!.need);
    for (const s of steps) expect([MOVE.armL, MOVE.armR]).toContain(s.need);
  });

  it('a pista tem area livre de obstaculos em volta dos chefes e e identica sem eles', () => {
    const t = generateTrack({ seed: 3, bossPlan: BOSS_PLANS.easy });
    expect(t.bosses).toHaveLength(2);
    for (const b of t.bosses) {
      expect(t.entities.filter((e) => e.z > b.z - 70 && e.z < b.z + 15)).toEqual([]);
    }
    expect(generateTrack({ seed: 3 }).bosses).toEqual([]);
    expect(generateTrack({ seed: 3, bossPlan: null }).entities).toEqual(generateTrack({ seed: 3 }).entities);
  });
});

describe('BossEncounter', () => {
  const spec: BossSpec = { id: 0, kind: 'mid', z: 100, steps: [{ need: MOVE.armL }, { need: MOVE.legR | MOVE.armR }], holdSec: 0.3, timeoutSec: 10 };

  it('cada jogador cumpre os passos em ordem e o chefe cai quando todos terminam', () => {
    const b = new BossEncounter(spec, 86);
    b.startFight();
    const eligible = [true, true, false, false];
    const feed = (m0: number, m1: number, sec: number) => { for (let t = 0; t < sec; t += DT) b.stepFight(DT, eligible, [m0, m1, 0, 0]); };
    expect(b.hp).toBe(1);
    feed(MOVE.legL, 0, 1);                 // movimento errado: nada
    expect(b.idx[0]).toBe(0);
    feed(MOVE.armL, MOVE.armL, 0.5);       // passo 1 dos dois
    expect(b.idx.slice(0, 2)).toEqual([1, 1]);
    expect(b.hp).toBeCloseTo(0.5, 1);
    feed(MOVE.legR | MOVE.armR, 0, 0.5);   // jogador 0 termina, jogador 1 ainda nao
    expect(b.done).toEqual([true, false, false, false]);
    expect(b.phase).toBe('fight');
    feed(0, MOVE.legR | MOVE.armR, 0.5);
    expect(b.phase).toBe('defeated');
    expect(b.tired).toBe(false);
    expect(b.hp).toBe(0);
  });

  it('combinacao exige os dois movimentos ao mesmo tempo (so um nao vale)', () => {
    const b = new BossEncounter({ ...spec, steps: [{ need: MOVE.legR | MOVE.armR }] }, 86);
    b.startFight();
    for (let t = 0; t < 2; t += DT) b.stepFight(DT, [true, false, false, false], [MOVE.armR, 0, 0, 0]);
    expect(b.idx[0]).toBe(0);
  });

  it('se ninguem consegue, o chefe cansa no tempo limite (nao trava o jogo)', () => {
    const b = new BossEncounter(spec, 86);
    b.startFight();
    let ev: ReturnType<BossEncounter['stepFight']> = [];
    for (let t = 0; t < 11; t += DT) ev = ev.concat(b.stepFight(DT, [true, false, false, false], [0, 0, 0, 0]));
    expect(b.phase).toBe('defeated');
    expect(b.tired).toBe(true);
    expect(ev.some((e) => e.type === 'defeated' && e.tired)).toBe(true);
  });

  it('jogador que sai do quadro nao segura os outros', () => {
    const b = new BossEncounter({ ...spec, steps: [{ need: MOVE.armL }] }, 86);
    b.startFight();
    for (let t = 0; t < 1; t += DT) b.stepFight(DT, [true, false, false, false], [MOVE.armL, 0, 0, 0]);
    expect(b.phase).toBe('defeated');
  });
});

describe('GameSim com chefes', () => {
  const FAST: Partial<SimConfig> = { autoStartSec: 1, countdownSec: 1, finishHoldSec: 2, baseSpeed: 12, maxSpeed: 12 };
  const spec: BossSpec = { id: 0, kind: 'mid', z: 150, steps: [{ need: MOVE.armL }], holdSec: 0.3, timeoutSec: 8 };
  const make = () => {
    const sim = new GameSim(FAST, 1, { ...makeTrack([], 300), bosses: [spec] });
    sim.join(0);
    sim.setInput(0, { present: true, x: 0.5, jumpStart: false, crouching: false });
    sim.start();
    return sim;
  };
  const step = (sim: GameSim, moves: number, ev: SimEvent[]) => {
    sim.setInput(0, { present: true, x: 0.5, jumpStart: false, crouching: false, moves });
    ev.push(...sim.update(DT));
  };

  it('a turma para antes do chefe, luta, e depois segue ate o castelo', () => {
    const sim = make();
    const ev: SimEvent[] = [];
    for (let i = 0; i < 3000 && !sim.boss; i++) step(sim, 0, ev);
    expect(sim.boss?.phase).toBe('approach');
    for (let i = 0; i < 600 && sim.boss?.phase === 'approach'; i++) step(sim, 0, ev);
    expect(sim.boss?.phase).toBe('fight');
    expect(sim.speed).toBe(0);
    const stoppedAt = sim.dist;
    expect(stoppedAt).toBeCloseTo(150 - 14, 0);
    for (let i = 0; i < 20; i++) step(sim, 0, ev);
    expect(sim.dist).toBe(stoppedAt);                       // parado enquanto luta
    for (let i = 0; i < 30; i++) step(sim, MOVE.armL, ev);  // faz o movimento
    expect(ev.some((e) => e.type === 'bossHit')).toBe(true);
    expect(ev.some((e) => e.type === 'bossDefeated' && !e.tired)).toBe(true);
    const score = sim.players[0]!.score;
    expect(score).toBeGreaterThanOrEqual(DEFAULT_SIM.bossStepPoints + DEFAULT_SIM.bossClearPoints + DEFAULT_SIM.bossTeamPoints);
    for (let i = 0; i < 6000 && sim.phase === 'running'; i++) step(sim, 0, ev);
    expect(sim.boss).toBeNull();
    expect(sim.dist).toBe(300);
    expect(ev.filter((e) => e.type === 'bossStart')).toHaveLength(1); // nao repete o mesmo chefe
  });

  it('sem fazer o movimento o chefe cansa e deixa passar', () => {
    const sim = make();
    const ev: SimEvent[] = [];
    for (let i = 0; i < 9000 && sim.phase === 'running' || sim.phase === 'countdown'; i++) step(sim, 0, ev);
    expect(ev.some((e) => e.type === 'bossDefeated' && e.tired)).toBe(true);
    expect(sim.dist).toBe(300);
  });

  it('voltar ao lobby limpa o encontro e a pista nova ganha chefes de novo', () => {
    const sim = make();
    const ev: SimEvent[] = [];
    for (let i = 0; i < 3000 && !sim.boss; i++) step(sim, 0, ev);
    sim.toLobby();
    expect(sim.boss).toBeNull();
    const s2 = new GameSim({ ...FAST, track: { bossPlan: BOSS_PLANS.easy } }, 1);
    expect(s2.track.bosses.length).toBe(2);
  });
});
