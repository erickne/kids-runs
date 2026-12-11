import { describe, expect, it } from 'vitest';
import { GestureTracker } from '../src/core/gestures';
import { DT, calibrated, run, stand } from './helpers';

describe('calibration', () => {
  it('needs N frames of a visible torso', () => {
    const t = new GestureTracker({ calibrationFrames: 12 });
    t.beginCalibration();
    run(t, stand(), 5 * DT);
    expect(t.isCalibrated).toBe(false);
    run(t, stand(), 10 * DT);
    expect(t.isCalibrated).toBe(true);
  });

  it('does not emit jump or crouch before calibration', () => {
    const t = new GestureTracker();
    t.beginCalibration();
    const outs = run(t, stand(0.5, { hipDy: -0.5 }), 0.2);
    expect(outs.every((o) => !o.jumpStart && !o.crouching && !o.calibrated)).toBe(true);
  });

  it('beginCalibration resets a previous calibration', () => {
    const t = calibrated();
    expect(t.isCalibrated).toBe(true);
    t.beginCalibration();
    expect(t.isCalibrated).toBe(false);
  });

  it('uses the median so a bad frame does not poison the reference', () => {
    const t = new GestureTracker({ calibrationFrames: 9 });
    t.beginCalibration();
    run(t, stand(0.5), 4 * DT);
    run(t, stand(0.5, { hipDy: 1.5 }), 1 * DT); // outlier
    run(t, stand(0.5), 4 * DT);
    expect(t.isCalibrated).toBe(true);
    const outs = run(t, stand(0.5), 0.5);
    expect(outs.every((o) => o.posture === 'stand')).toBe(true);
  });
});

describe('jump', () => {
  it('fires jumpStart exactly once per jump', () => {
    const t = calibrated();
    const outs = run(t, stand(0.5, { hipDy: -0.42 }), 0.4);
    expect(outs.filter((o) => o.jumpStart)).toHaveLength(1);
    expect(outs.at(-1)?.posture).toBe('jump');
  });

  it('returns to stand when the hip comes back', () => {
    const t = calibrated();
    run(t, stand(0.5, { hipDy: -0.42 }), 0.3);
    const outs = run(t, stand(0.5), 0.3);
    expect(outs.at(-1)?.posture).toBe('stand');
  });

  it('ignores a small hip bounce below the threshold', () => {
    const t = calibrated();
    const outs = run(t, stand(0.5, { hipDy: -0.07 }), 1);
    expect(outs.some((o) => o.jumpStart)).toBe(false);
  });

  it('has a cooldown after landing, then allows the next jump', () => {
    const t = calibrated();
    run(t, stand(0.5, { hipDy: -0.42 }), 0.3);
    run(t, stand(0.5), 0.1);
    const early = run(t, stand(0.5, { hipDy: -0.42 }), 0.1);
    expect(early.some((o) => o.jumpStart)).toBe(false);
    run(t, stand(0.5), 0.5);
    const later = run(t, stand(0.5, { hipDy: -0.42 }), 0.2);
    expect(later.filter((o) => o.jumpStart)).toHaveLength(1);
  });

  it('hysteresis: hovering between enter and exit does not retrigger', () => {
    const t = calibrated();
    run(t, stand(0.5, { hipDy: -0.42 }), 0.2);
    const outs = run(t, stand(0.5, { hipDy: -0.09 }), 0.5); // entre -0.12 e -0.06
    expect(outs.every((o) => !o.jumpStart && o.posture === 'jump')).toBe(true);
  });
});

describe('crouch', () => {
  it('requires the hold time (debounce)', () => {
    const t = calibrated();
    const blip = run(t, stand(0.5, { hipDy: 0.4 }), 2 * DT); // ~0.067 s < 0.1 s
    expect(blip.some((o) => o.crouching)).toBe(false);
  });

  it('crouches when held and releases with hysteresis', () => {
    const t = calibrated();
    const down = run(t, stand(0.5, { hipDy: 0.4 }), 0.4);
    expect(down.at(-1)?.crouching).toBe(true);
    const mid = run(t, stand(0.5, { hipDy: 0.15 }), 0.3); // acima do exit (0.10): continua
    expect(mid.at(-1)?.crouching).toBe(true);
    const up = run(t, stand(0.5), 0.3);
    expect(up.at(-1)?.crouching).toBe(false);
  });

  it('a landing bounce right after a jump is not a crouch', () => {
    const t = calibrated();
    run(t, stand(0.5, { hipDy: -0.42 }), 0.3);
    const land = run(t, stand(0.5, { hipDy: 0.3 }), 2 * DT);
    expect(land.some((o) => o.crouching)).toBe(false);
  });

  it('reports relHip in torso units', () => {
    const t = calibrated();
    const out = run(t, stand(0.5, { hipDy: 0.3 }), 0.5).at(-1);
    expect(out?.relHip).toBeCloseTo(0.3, 1);
  });
});

describe('lateral position', () => {
  const settle = (cx: number, cfg = {}) => run(calibrated(cx, cfg), stand(cx), 1).at(-1) as ReturnType<GestureTracker['update']>;

  it('mirrors x by default (camera faces the kids)', () => {
    expect(settle(0.2).x).toBeCloseTo((1 - 0.2 - 0.05) / 0.9, 2);
  });

  it('does not mirror when flip is off', () => {
    expect(settle(0.2, { flipX: false }).x).toBeCloseTo((0.2 - 0.05) / 0.9, 2);
  });

  it('flags and clamps outside the play zone', () => {
    const o = settle(0.01);
    expect(o.outOfZone).toBe(true);
    expect(o.x).toBeGreaterThanOrEqual(0);
    expect(o.x).toBeLessThanOrEqual(1);
    expect(settle(0.5).outOfZone).toBe(false);
  });

  it('smooths sudden position jumps', () => {
    const t = calibrated(0.2);
    const first = t.update(stand(0.8), DT);
    expect(first.x).toBeGreaterThan(0.1);
    expect(first.x).toBeLessThan(0.8);
    const later = run(t, stand(0.8), 1).at(-1);
    expect(later?.x).toBeCloseTo((1 - 0.8 - 0.05) / 0.9, 1);
  });

  it('setFlip changes mapping at runtime', () => {
    const t = calibrated(0.2);
    t.setFlip(false);
    expect(run(t, stand(0.2), 1).at(-1)?.x).toBeCloseTo((0.2 - 0.05) / 0.9, 1);
  });

  it('holds the last x and reports absent when the person disappears', () => {
    const t = calibrated(0.3);
    const seen = run(t, stand(0.3), 0.5).at(-1);
    const gone = t.update(null, DT);
    expect(gone.present).toBe(false);
    expect(gone.x).toBeCloseTo(seen?.x as number);
    expect(gone.jumpStart || gone.crouching).toBe(false);
  });

  it('followOnly tracks x without calibrating', () => {
    const t = new GestureTracker();
    t.beginCalibration();
    const out = t.followOnly(stand(0.3), DT);
    expect(out.present).toBe(true);
    expect(out.calibrated).toBe(false);
    expect(out.x).toBeCloseTo((1 - 0.3 - 0.05) / 0.9, 2);
  });
});

describe('robustness', () => {
  it('slowly follows the child standing posture drift (no false crouch)', () => {
    const t = calibrated();
    const outs = run(t, stand(0.5, { hipDy: 0.05 }), 30);
    expect(outs.some((o) => o.crouching || o.jumpStart)).toBe(false);
    expect(Math.abs(outs.at(-1)?.relHip as number)).toBeLessThan(0.02);
  });

  it('retainCalibration keeps the reference after a tracking loss', () => {
    const t = calibrated();
    t.retainCalibration();
    expect(t.isCalibrated).toBe(true);
    expect(run(t, stand(0.5, { hipDy: -0.42 }), 0.3).some((o) => o.jumpStart)).toBe(true);
  });

  it('survives frames with hidden hips without throwing or false triggers', () => {
    const t = calibrated();
    const p = stand(0.5);
    const hidden = { ...p, kp: p.kp.map((k, i) => (i === 11 || i === 12 ? ([k[0], k[1], 0] as const) : k)) };
    const outs = run(t, hidden, 1);
    expect(outs.some((o) => o.jumpStart || o.crouching)).toBe(false);
  });
});
