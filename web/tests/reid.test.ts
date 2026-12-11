import { describe, expect, it } from 'vitest';
import { SlotManager } from '../src/core/slots';
import { sigDistance } from '../src/core/appearance';
import type { Person } from '../src/core/types';
import { DT, stand } from './helpers';

const RED = [110, 190, 170] as const;
const BLUE = [110, 120, 80] as const;

const withSig = (p: Person, sig: readonly [number, number, number]): Person => ({ ...p, sig });
const kid = (cx: number, id: number, sig: readonly [number, number, number], armsUp = false) =>
  withSig(stand(cx, { armsUp }, id), sig);

function drive(sm: SlotManager, clock: { now: number }, people: (t: number) => Person[], seconds: number) {
  const n = Math.round(seconds / DT);
  let frames = [] as ReturnType<SlotManager['update']>['frames'];
  for (let i = 0; i < n; i++) {
    clock.now += DT;
    frames = sm.update(clock.now, DT, people(clock.now)).frames;
  }
  return frames;
}

/** Dois jogadores prontos: vermelho em 0.3 (slot 0) e azul em 0.7 (slot 1). */
function twoPlayers() {
  const sm = new SlotManager();
  const clock = { now: 0 };
  drive(sm, clock, () => [kid(0.3, 1, RED, true), kid(0.7, 2, BLUE)], 0.7);
  drive(sm, clock, () => [kid(0.3, 1, RED, true), kid(0.7, 2, BLUE, true)], 0.7);
  drive(sm, clock, () => [kid(0.3, 1, RED), kid(0.7, 2, BLUE)], 1.5);
  return { sm, clock };
}

describe('sigDistance', () => {
  it('e zero para iguais e grande para cores diferentes', () => {
    expect(sigDistance(RED, RED)).toBe(0);
    expect(sigDistance(RED, BLUE)).toBeGreaterThan(60);
  });
});

describe('reidentificacao apos cruzamento', () => {
  it('reata ao fantasma de mesma cor mesmo longe da posicao antiga', () => {
    const { sm, clock } = twoPlayers();
    // vermelho some (atras do azul) e volta com ID novo do outro lado
    drive(sm, clock, () => [kid(0.7, 2, BLUE)], 1.0);
    const frames = drive(sm, clock, () => [kid(0.7, 2, BLUE), kid(0.55, 9, RED)], 0.3);
    expect(frames[0]?.trackerId).toBe(9);
    expect(frames[1]?.trackerId).toBe(2);
  });

  it('nao reata a quem tem cor diferente, mesmo perto', () => {
    const { sm, clock } = twoPlayers();
    drive(sm, clock, () => [kid(0.7, 2, BLUE)], 1.0);
    // alguem de cor muito diferente (verde) aparece onde o vermelho estava
    const GREEN = [150, 90, 170] as const;
    const frames = drive(sm, clock, () => [kid(0.7, 2, BLUE), kid(0.3, 9, GREEN)], 0.3);
    expect(frames[0]?.trackerId).not.toBe(9);
  });

  it('corrige IDs trocados pelo rastreador quando as criancas se cruzam', () => {
    const { sm, clock } = twoPlayers();
    // o rastreador troca os IDs: agora o ID 1 esta na camiseta azul e o 2 na vermelha
    const frames = drive(sm, clock, () => [kid(0.5, 1, BLUE), kid(0.52, 2, RED)], 0.8);
    expect(frames[0]?.person?.sig).toEqual(RED); // slot do vermelho segue o vermelho
    expect(frames[1]?.person?.sig).toEqual(BLUE);
  });

  it('nao troca nada quando as cores se parecem (sem evidencia)', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    const A = [110, 128, 128] as const;
    const B = [112, 130, 127] as const;
    drive(sm, clock, () => [kid(0.3, 1, A, true), kid(0.7, 2, B)], 0.7);
    drive(sm, clock, () => [kid(0.3, 1, A, true), kid(0.7, 2, B, true)], 0.7);
    drive(sm, clock, () => [kid(0.3, 1, A), kid(0.7, 2, B)], 1.5);
    const frames = drive(sm, clock, () => [kid(0.5, 1, B), kid(0.52, 2, A)], 0.8);
    expect(frames[0]?.trackerId).toBe(1);
    expect(frames[1]?.trackerId).toBe(2);
  });
});
