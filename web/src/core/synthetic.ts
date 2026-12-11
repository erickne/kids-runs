import type { Keypoint, Person } from './types';

/** Port do gerador Python (server/app/skeleton.py): usado em testes e no modo demo offline. */
export const TORSO = 0.17;

export interface SkeletonOpts { cx: number; hipY?: number; torso?: number; armsUp?: boolean; hipDy?: number; conf?: number }

export function synthSkeleton(o: SkeletonOpts): Keypoint[] {
  const { cx, hipY = 0.55, torso = TORSO, armsUp = false, hipDy = 0, conf = 0.95 } = o;
  const hy = hipY + hipDy * torso;
  const sy = hy - torso;
  const sw = 0.05;
  const hw = 0.035;
  const squat = Math.max(0, hipDy);
  const lift = Math.max(0, -hipDy);
  const [elbowDy, wristDy] = armsUp ? [-0.06, -0.16] : [0.08, 0.16];
  const k = (x: number, y: number): Keypoint => [x, y, conf];
  return [
    k(cx, sy - 0.07), k(cx - 0.012, sy - 0.08), k(cx + 0.012, sy - 0.08), k(cx - 0.03, sy - 0.07), k(cx + 0.03, sy - 0.07),
    k(cx - sw, sy), k(cx + sw, sy),
    k(cx - sw - 0.01, sy + elbowDy), k(cx + sw + 0.01, sy + elbowDy),
    k(cx - sw - 0.015, sy + wristDy), k(cx + sw + 0.015, sy + wristDy),
    k(cx - hw, hy), k(cx + hw, hy),
    k(cx - hw - 0.02 * squat, hy + 0.1 - 0.05 * squat), k(cx + hw + 0.02 * squat, hy + 0.1 - 0.05 * squat),
    k(cx - hw, hy + 0.2 - 0.1 * squat - 0.02 * lift), k(cx + hw, hy + 0.2 - 0.1 * squat - 0.02 * lift),
  ];
}

export function personFrom(id: number, o: SkeletonOpts): Person {
  const kp = synthSkeleton(o);
  const xs = kp.map((p) => p[0]);
  const ys = kp.map((p) => p[1]);
  return { id, kp, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

export function syntheticPeople(t: number, count = 4): Person[] {
  const people: Person[] = [];
  for (let i = 0; i < count; i++) {
    const joinAt = 0.5 + 0.9 * i;
    if (t < joinAt) continue;
    const local = t - joinAt;
    const armsUp = local < 1.2;
    const cx = 0.5 + 0.32 * Math.sin(0.5 * t + i * 1.7);
    let hipDy = 0;
    if (!armsUp) {
      const hopPeriod = 3 + 0.7 * i;
      const hp = t % hopPeriod;
      if (hp < 0.55) hipDy = -0.42 * Math.sin((Math.PI * hp) / 0.55);
      const crouchPeriod = 5 + 0.9 * i;
      const cp = (t + 1.3 * i) % crouchPeriod;
      if (cp < 0.9) hipDy = 0.38 * Math.sin((Math.PI * cp) / 0.9);
    }
    people.push(personFrom(101 + i, { cx, armsUp, hipDy }));
  }
  return people;
}
