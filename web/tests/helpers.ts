import { GestureTracker } from '../src/core/gestures';
import { personFrom, type SkeletonOpts } from '../src/core/synthetic';
import type { Person } from '../src/core/types';

export const DT = 1 / 30;

export const stand = (cx = 0.5, o: Partial<SkeletonOpts> = {}, id = 1): Person => personFrom(id, { cx, ...o });

/** Alimenta o tracker por `seconds` com a mesma pessoa. Devolve todas as saidas. */
export function run(tracker: GestureTracker, person: Person | null, seconds: number, dt = DT) {
  const outs = [];
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) outs.push(tracker.update(person, dt));
  return outs;
}

export function calibrated(cx = 0.5, cfg = {}): GestureTracker {
  const t = new GestureTracker(cfg);
  t.beginCalibration();
  run(t, stand(cx), 1);
  return t;
}
