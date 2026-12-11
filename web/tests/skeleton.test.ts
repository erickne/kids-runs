import { describe, expect, it } from 'vitest';
import { armsRaised, bodyX, hipCenter, shoulderCenter, torsoHeight } from '../src/core/skeleton';
import { KP, type Person } from '../src/core/types';
import { stand } from './helpers';

function withConf(p: Person, idx: number[], conf: number): Person {
  return { ...p, kp: p.kp.map((k, i) => (idx.includes(i) ? ([k[0], k[1], conf] as const) : k)) };
}

describe('skeleton helpers', () => {
  it('computes hip/shoulder centers and torso height', () => {
    const p = stand(0.4);
    expect(hipCenter(p)?.x).toBeCloseTo(0.4);
    expect(shoulderCenter(p)?.x).toBeCloseTo(0.4);
    expect(torsoHeight(p)).toBeCloseTo(0.17, 3);
  });

  it('falls back to a single hip when the other is hidden', () => {
    const p = withConf(stand(0.5), [KP.rightHip], 0.05);
    expect(hipCenter(p)?.x).toBeCloseTo(0.5 - 0.035);
  });

  it('returns null when both hips are hidden and bodyX falls back to shoulders then box', () => {
    const noHips = withConf(stand(0.3), [KP.leftHip, KP.rightHip], 0);
    expect(hipCenter(noHips)).toBeNull();
    expect(torsoHeight(noHips)).toBeNull();
    expect(bodyX(noHips)).toBeCloseTo(0.3);
    const nothing = withConf(stand(0.3), [KP.leftHip, KP.rightHip, KP.leftShoulder, KP.rightShoulder], 0);
    const x = bodyX(nothing);
    expect(x).toBeCloseTo((nothing.box[0] + nothing.box[2]) / 2);
  });

  it('detects arms raised only when both wrists are clearly above shoulders', () => {
    expect(armsRaised(stand(0.5, { armsUp: true }))).toBe(true);
    expect(armsRaised(stand(0.5))).toBe(false);
  });

  it('does not count one raised arm', () => {
    const p = stand(0.5, { armsUp: true });
    const down = stand(0.5);
    const oneArm: Person = { ...p, kp: p.kp.map((k, i) => (i === KP.rightWrist ? (down.kp[i] as typeof k) : k)) };
    expect(armsRaised(oneArm)).toBe(false);
  });

  it('ignores low-confidence wrists', () => {
    expect(armsRaised(withConf(stand(0.5, { armsUp: true }), [KP.leftWrist], 0.1))).toBe(false);
  });

  it('is not fooled by a hand resting at shoulder height', () => {
    const p = stand(0.5);
    const lvl: Person = { ...p, kp: p.kp.map((k, i) => (i === KP.leftWrist || i === KP.rightWrist ? ([k[0], (p.kp[KP.leftShoulder] as typeof k)[1], k[2]] as const) : k)) };
    expect(armsRaised(lvl)).toBe(false);
  });
});
