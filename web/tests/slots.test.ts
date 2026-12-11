import { describe, expect, it } from 'vitest';
import { SlotManager } from '../src/core/slots';
import type { Person } from '../src/core/types';
import { DT, stand } from './helpers';

/** Avanca o gerenciador por `seconds`, devolvendo os eventos acumulados e o ultimo quadro. */
function drive(sm: SlotManager, clock: { now: number }, people: (t: number) => Person[], seconds: number, opts = {}) {
  const events = [];
  let frames = [] as ReturnType<SlotManager['update']>['frames'];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    clock.now += DT;
    const r = sm.update(clock.now, DT, people(clock.now), opts);
    events.push(...r.events);
    frames = r.frames;
  }
  return { events, frames };
}

const raised = (cx: number, id = 1) => stand(cx, { armsUp: true }, id);
const idle = (cx: number, id = 1) => stand(cx, {}, id);

describe('joining', () => {
  it('joins after raising both arms for the hold time', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    const { events } = drive(sm, clock, () => [raised(0.5)], 0.7);
    expect(events).toContainEqual({ type: 'joined', slot: 0 });
    expect(sm.states[0]).toBe('calibrating');
  });

  it('does not join when the arms are only briefly raised', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    const { events } = drive(sm, clock, () => [raised(0.5)], 0.3);
    expect(events.filter((e) => e.type === 'joined')).toHaveLength(0);
  });

  it('interrupting the gesture resets the hold timer', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    drive(sm, clock, () => [raised(0.5)], 0.4);
    drive(sm, clock, () => [idle(0.5)], 0.1);
    const { events } = drive(sm, clock, () => [raised(0.5)], 0.4);
    expect(events.filter((e) => e.type === 'joined')).toHaveLength(0);
  });

  it('ignores people who never raise their arms (e.g. an adult walking by)', () => {
    const sm = new SlotManager();
    const { events } = drive(sm, { now: 0 }, () => [idle(0.2, 9)], 3);
    expect(events).toHaveLength(0);
    expect(sm.occupied).toBe(0);
  });

  it('assigns slots in order of joining', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    const { events } = drive(sm, clock, (t) => (t < 1 ? [raised(0.3, 11)] : [idle(0.3, 11), raised(0.7, 12)]), 2);
    const joined = events.filter((e) => e.type === 'joined');
    expect(joined).toEqual([{ type: 'joined', slot: 0 }, { type: 'joined', slot: 1 }]);
    expect(sm.states.slice(0, 2)).not.toContain('empty');
  });

  it('ignores a 5th player', () => {
    const sm = new SlotManager();
    const people = [1, 2, 3, 4, 5].map((id) => raised(0.1 + id * 0.15, id));
    const { events } = drive(sm, { now: 0 }, () => people, 1);
    expect(events.filter((e) => e.type === 'joined')).toHaveLength(4);
    expect(sm.occupied).toBe(4);
  });

  it('respects allowJoin=false and blocked slots', () => {
    const sm = new SlotManager();
    expect(drive(sm, { now: 0 }, () => [raised(0.5)], 1, { allowJoin: false }).events).toHaveLength(0);
    const sm2 = new SlotManager();
    const { events } = drive(sm2, { now: 0 }, () => [raised(0.5)], 1, { blocked: new Set([0]) });
    expect(events).toContainEqual({ type: 'joined', slot: 1 });
  });
});

describe('calibration flow', () => {
  it('calibrates once arms are down and the kid stands still, then becomes active', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    const phase = (t: number) => (t < 0.8 ? [raised(0.5)] : [idle(0.5)]);
    const { events, frames } = drive(sm, clock, phase, 3);
    expect(events).toContainEqual({ type: 'calibrated', slot: 0 });
    expect(frames[0]?.state).toBe('active');
    expect(frames[0]?.gesture.calibrated).toBe(true);
  });

  it('does not calibrate while the arms stay up', () => {
    const sm = new SlotManager();
    const { events } = drive(sm, { now: 0 }, () => [raised(0.5)], 4);
    expect(events.filter((e) => e.type === 'calibrated')).toHaveLength(0);
  });

  it('after calibration a jump produces a jumpStart in that slot', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    drive(sm, clock, (t) => (t < 0.8 ? [raised(0.5)] : [idle(0.5)]), 3);
    const { frames } = drive(sm, clock, () => [stand(0.5, { hipDy: -0.42 })], 0.1);
    expect(frames[0]?.gesture.jumpStart || frames[0]?.gesture.posture === 'jump').toBe(true);
  });
});

describe('losing and regaining a player', () => {
  const joinedManager = () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    drive(sm, clock, (t) => (t < 0.8 ? [raised(0.3)] : [idle(0.3)]), 3);
    return { sm, clock };
  };

  it('keeps the slot through a one-frame tracker flicker', () => {
    const { sm, clock } = joinedManager();
    const { events } = drive(sm, clock, () => [], 0.1);
    expect(events.filter((e) => e.type === 'ghost')).toHaveLength(0);
    expect(sm.states[0]).toBe('active');
  });

  it('turns ghost after the grace time and frees the slot after ghostSec', () => {
    const { sm, clock } = joinedManager();
    const g = drive(sm, clock, () => [], 0.7);
    expect(g.events).toContainEqual({ type: 'ghost', slot: 0 });
    expect(g.frames[0]?.present).toBe(false);
    const r = drive(sm, clock, () => [], 3.2);
    expect(r.events).toContainEqual({ type: 'released', slot: 0 });
    expect(sm.states[0]).toBe('empty');
  });

  it('keeps the last x while ghost', () => {
    const { sm, clock } = joinedManager();
    const before = drive(sm, clock, () => [idle(0.3)], 0.2).frames[0]?.gesture.x as number;
    const ghost = drive(sm, clock, () => [], 1).frames[0];
    expect(ghost?.state).toBe('ghost');
    expect(ghost?.gesture.x).toBeCloseTo(before, 1);
  });

  it('reattaches a new tracker id appearing near the last position', () => {
    const { sm, clock } = joinedManager();
    drive(sm, clock, () => [], 1);
    const { events, frames } = drive(sm, clock, () => [idle(0.33, 77)], 0.2);
    expect(events).toContainEqual({ type: 'reattached', slot: 0 });
    expect(frames[0]?.state).toBe('active');
    expect(frames[0]?.trackerId).toBe(77);
  });

  it('keeps the calibration after reattaching (can jump right away)', () => {
    const { sm, clock } = joinedManager();
    drive(sm, clock, () => [], 1);
    drive(sm, clock, () => [idle(0.3, 77)], 0.2);
    const { frames } = drive(sm, clock, () => [stand(0.3, { hipDy: -0.42 }, 77)], 0.2);
    expect(frames[0]?.gesture.posture).toBe('jump');
  });

  it('does not reattach someone far from the last position', () => {
    const { sm, clock } = joinedManager();
    drive(sm, clock, () => [], 1);
    const { events } = drive(sm, clock, () => [idle(0.9, 88)], 0.3);
    expect(events.filter((e) => e.type === 'reattached')).toHaveLength(0);
    expect(sm.states[0]).toBe('ghost');
  });

  it('resumes when the same tracker id returns during ghost', () => {
    const { sm, clock } = joinedManager();
    drive(sm, clock, () => [], 1);
    const { events } = drive(sm, clock, () => [idle(0.3, 1)], 0.2);
    expect(events).toContainEqual({ type: 'reattached', slot: 0 });
  });

  it('picks the nearest ghost when several are lost', () => {
    const sm = new SlotManager();
    const clock = { now: 0 };
    const both = (t: number) => (t < 0.8 ? [raised(0.2, 1), raised(0.8, 2)] : [idle(0.2, 1), idle(0.8, 2)]);
    drive(sm, clock, both, 3);
    drive(sm, clock, () => [], 1);
    const { frames } = drive(sm, clock, () => [idle(0.78, 55)], 0.2);
    const slotOf55 = frames.findIndex((f) => f.trackerId === 55);
    expect(slotOf55).toBe(1); // o fantasma mais proximo de x=0.78 e o do slot 1 (x=0.8)
  });
});

describe('misc', () => {
  it('reset frees every slot', () => {
    const sm = new SlotManager();
    drive(sm, { now: 0 }, () => [raised(0.5)], 1);
    expect(sm.occupied).toBe(1);
    sm.reset();
    expect(sm.occupied).toBe(0);
  });

  it('setFlip is propagated to trackers', () => {
    const smA = new SlotManager();
    const smB = new SlotManager();
    smB.setFlip(false);
    const run = (sm: SlotManager) => drive(sm, { now: 0 }, (t) => (t < 0.8 ? [raised(0.2)] : [idle(0.2)]), 3).frames[0]?.gesture.x as number;
    expect(run(smA)).toBeGreaterThan(0.5);
    expect(run(smB)).toBeLessThan(0.5);
  });
});
