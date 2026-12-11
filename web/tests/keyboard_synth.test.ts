import { describe, expect, it } from 'vitest';
import { KEY_BINDINGS, KeyboardInput } from '../src/core/keyboard';
import { armsRaised, torsoHeight } from '../src/core/skeleton';
import { synthSkeleton, syntheticPeople } from '../src/core/synthetic';

describe('KeyboardInput', () => {
  it('moves x while a direction key is held, clamped to 0..1', () => {
    const kb = new KeyboardInput(1);
    kb.keyDown('ArrowRight');
    expect(kb.step(0, 0.2).x).toBeCloseTo(0.7);
    for (let i = 0; i < 20; i++) kb.step(0, 0.2);
    expect(kb.step(0, 0.2).x).toBe(1);
    kb.keyUp('ArrowRight');
    kb.keyDown('ArrowLeft');
    expect(kb.step(0, 0.1).x).toBeCloseTo(0.9);
  });

  it('jump is a single pulse per key press and ignores auto-repeat', () => {
    const kb = new KeyboardInput();
    kb.keyDown('ArrowUp');
    expect(kb.step(0, 0.02).jumpStart).toBe(true);
    expect(kb.step(0, 0.02).jumpStart).toBe(false);
    kb.keyDown('ArrowUp', true);
    expect(kb.step(0, 0.02).jumpStart).toBe(false);
    kb.keyUp('ArrowUp');
    kb.keyDown('ArrowUp');
    expect(kb.step(0, 0.02).jumpStart).toBe(true);
  });

  it('crouch is held', () => {
    const kb = new KeyboardInput();
    kb.keyDown('ArrowDown');
    expect(kb.step(0, 0.02).crouching).toBe(true);
    kb.keyUp('ArrowDown');
    expect(kb.step(0, 0.02).crouching).toBe(false);
  });

  it('each player has distinct keys', () => {
    const all = KEY_BINDINGS.flatMap((b) => [b.left, b.right, b.jump, b.crouch, ...b.moves]);
    expect(new Set(all).size).toBe(all.length);
    const kb = new KeyboardInput();
    expect(kb.keyDown('KeyA')).toBe(true);
    expect(kb.takeTouched()).toEqual([1]);
    expect(kb.takeTouched()).toEqual([]);
    expect(kb.keyDown('KeyM')).toBe(false);
  });

  it('releaseAll clears held keys (window blur)', () => {
    const kb = new KeyboardInput(1);
    kb.keyDown('ArrowRight');
    kb.releaseAll();
    expect(kb.step(0, 0.5).x).toBeCloseTo(0.5);
  });

  it('unknown slot yields no input', () => {
    expect(new KeyboardInput().step(9, 0.1).present).toBe(false);
  });
});

describe('synthetic generator (TS port)', () => {
  it('has 17 keypoints in the unit square', () => {
    for (const o of [{ cx: 0.5 }, { cx: 0.5, armsUp: true }, { cx: 0.5, hipDy: -0.4 }, { cx: 0.5, hipDy: 0.4 }]) {
      const kp = synthSkeleton(o);
      expect(kp).toHaveLength(17);
      expect(kp.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1)).toBe(true);
    }
  });

  it('matches the Python generator on the invariants the game relies on', () => {
    const p = syntheticPeople(10)[0];
    expect(p && torsoHeight(p)).toBeCloseTo(0.17, 2);
    expect(armsRaised(syntheticPeople(1.0)[0] as NonNullable<ReturnType<typeof syntheticPeople>[0]>)).toBe(true);
  });

  it('players join staggered with stable ids', () => {
    expect(syntheticPeople(0)).toHaveLength(0);
    expect(syntheticPeople(1)).toHaveLength(1);
    expect(syntheticPeople(10).map((p) => p.id)).toEqual([101, 102, 103, 104]);
    expect(syntheticPeople(3.3)).toEqual(syntheticPeople(3.3));
  });
});
