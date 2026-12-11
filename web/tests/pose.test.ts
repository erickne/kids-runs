import { describe, expect, it } from 'vitest';
import { CROUCH_DROP, CROUCH_FULL, CROUCH_START, SHIN, THIGH, bodyPose, crouchAmount, legIK } from '../src/game/pose';
import { KP, type Keypoint, type Person } from '../src/core/types';

/** Pessoa minima: so ombros e (opcionalmente) quadris; o resto fica invisivel. */
function torso(opts: { shoulders: [number, number][]; hips?: [number, number][]; conf?: number }): Person {
  const kp: Keypoint[] = Array.from({ length: 17 }, () => [0, 0, 0] as const);
  const c = opts.conf ?? 0.9;
  const set = (i: number, p: [number, number] | undefined) => { if (p) kp[i] = [p[0], p[1], c]; };
  set(KP.leftShoulder, opts.shoulders[0]);
  set(KP.rightShoulder, opts.shoulders[1]);
  set(KP.leftHip, opts.hips?.[0]);
  set(KP.rightHip, opts.hips?.[1]);
  return { id: 1, kp, box: [0, 0, 1, 1] };
}

const upright = torso({ shoulders: [[0.45, 0.4], [0.55, 0.4]], hips: [[0.46, 0.7], [0.54, 0.7]] });

describe('crouchAmount', () => {
  it('e zero em pe, subindo ou ate o inicio da descida', () => {
    expect(crouchAmount(0)).toBe(0);
    expect(crouchAmount(-0.3)).toBe(0);
    expect(crouchAmount(CROUCH_START)).toBe(0);
  });

  it('cresce de forma continua com a queda do quadril', () => {
    const mid = crouchAmount((CROUCH_START + CROUCH_FULL) / 2);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    expect(crouchAmount(0.15)).toBeLessThan(crouchAmount(0.25));
  });

  it('satura em 1 no agachamento completo', () => {
    expect(crouchAmount(CROUCH_FULL)).toBe(1);
    expect(crouchAmount(CROUCH_FULL + 1)).toBe(1);
  });

  it('o agachamento que dispara o jogo (0.2 do tronco) ja aparece bem marcado', () => {
    expect(crouchAmount(0.2)).toBeGreaterThan(0.5);
  });
});

describe('bodyPose.lean', () => {
  it('e zero com o tronco reto', () => {
    expect(bodyPose(upright, false).lean).toBeCloseTo(0, 5);
  });

  it('sem pessoa nao inclina', () => {
    expect(bodyPose(null, false).lean).toBe(0);
  });

  it('inclinar o tronco para um lado inclina o boneco; o espelho inverte o sinal', () => {
    // ombros deslocados para a direita da imagem em relacao ao quadril
    const leaning = torso({ shoulders: [[0.55, 0.4], [0.65, 0.4]], hips: [[0.46, 0.7], [0.54, 0.7]] });
    const normal = bodyPose(leaning, false).lean;
    const mirrored = bodyPose(leaning, true).lean;
    expect(Math.abs(normal)).toBeGreaterThan(0.1);
    expect(mirrored).toBeCloseTo(-normal, 5);
  });

  it('usa a linha dos ombros quando o quadril nao aparece', () => {
    // ombro direito mais baixo na imagem: ombros inclinados
    const tilted = torso({ shoulders: [[0.45, 0.38], [0.55, 0.44]] });
    expect(Math.abs(bodyPose(tilted, false).lean)).toBeGreaterThan(0.05);
    expect(bodyPose(tilted, true).lean).toBeCloseTo(-bodyPose(tilted, false).lean, 5);
  });

  it('limita a inclinacao a um maximo razoavel', () => {
    const extreme = torso({ shoulders: [[0.9, 0.5], [1, 0.5]], hips: [[0.1, 0.7], [0.2, 0.7]] });
    expect(Math.abs(bodyPose(extreme, false).lean)).toBeLessThanOrEqual(0.45);
  });

  it('ignora pontos de baixa confianca', () => {
    const faint = torso({ shoulders: [[0.55, 0.4], [0.65, 0.4]], hips: [[0.46, 0.7], [0.54, 0.7]], conf: 0.1 });
    expect(bodyPose(faint, false).lean).toBe(0);
  });
});

describe('legIK', () => {
  it('sem queda as pernas ficam retas', () => {
    expect(legIK(0)).toEqual({ upper: 0, lower: 0 });
  });

  it('o pe continua no chao e sob o quadril: altura cai exatamente o drop', () => {
    for (const drop of [0.05, 0.15, CROUCH_DROP]) {
      const { upper, lower } = legIK(drop);
      const shinAbs = upper + lower; // angulo absoluto da canela (volta para dentro)
      const height = THIGH * Math.cos(upper) + SHIN * Math.cos(shinAbs);
      const footX = THIGH * Math.sin(upper) + SHIN * Math.sin(shinAbs);
      expect(height).toBeCloseTo(THIGH + SHIN - drop, 3);
      expect(footX).toBeCloseTo(0, 3);
    }
  });

  it('abre mais a coxa quanto mais desce e limita o drop', () => {
    expect(legIK(0.2).upper).toBeGreaterThan(legIK(0.1).upper);
    expect(legIK(5)).toEqual(legIK(CROUCH_DROP));
  });
});
