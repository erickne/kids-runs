import { describe, expect, it } from 'vitest';
import { GameController } from '../src/core/controller';
import type { SimEvent } from '../src/core/sim';
import { syntheticPeople } from '../src/core/synthetic';
import { DT, stand } from './helpers';

const FAST = { autoStartSec: 1, countdownSec: 1, finishHoldSec: 1 };

function drive(c: GameController, clock: { t: number }, seconds: number, people?: (t: number) => ReturnType<typeof syntheticPeople>) {
  const ev: SimEvent[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    clock.t += DT;
    if (people) c.onPoses(people(clock.t));
    ev.push(...c.update(clock.t, DT));
  }
  return ev;
}
const types = (ev: SimEvent[], t: string) => ev.filter((e) => e.type === t);

describe('keyboard players', () => {
  it('pressing a key in the lobby joins that slot', () => {
    const c = new GameController({ sim: FAST });
    c.keyboard.keyDown('KeyA');
    const ev = drive(c, { t: 0 }, 0.1);
    expect(types(ev, 'joined')).toEqual([{ type: 'joined', slot: 1 }]);
    expect(c.sim.players[1]?.joined).toBe(true);
    expect(c.keyboardSlots.has(1)).toBe(true);
  });

  it('keyboard drives movement and jumps', () => {
    const c = new GameController({ sim: FAST });
    const clock = { t: 0 };
    c.keyboard.keyDown('ArrowRight');
    drive(c, clock, 0.5);
    expect(c.sim.players[0]?.x).toBeGreaterThan(0.8);
    c.keyboard.keyDown('ArrowUp');
    expect(types(drive(c, clock, 0.1), 'jump')).toHaveLength(1);
  });

  it('keys pressed after the race started do not add players', () => {
    const c = new GameController({ sim: FAST });
    const clock = { t: 0 };
    c.keyboard.keyDown('ArrowLeft');
    drive(c, clock, 3);
    expect(c.sim.phase).not.toBe('lobby');
    c.keyboard.keyDown('KeyD');
    drive(c, clock, 0.2);
    expect(c.sim.players[1]?.joined).toBe(false);
  });

  it('keyboard can be disabled', () => {
    const c = new GameController({ sim: FAST, keyboard: false });
    c.keyboard.keyDown('ArrowLeft');
    drive(c, { t: 0 }, 0.2);
    expect(c.sim.joinedCount).toBe(0);
  });

  it('a pose-based player cannot take a keyboard-owned slot', () => {
    const c = new GameController({ sim: FAST });
    const clock = { t: 0 };
    c.keyboard.keyDown('ArrowLeft'); // slot 0 do teclado
    drive(c, clock, 0.1);
    drive(c, clock, 1.2, () => [stand(0.5, { armsUp: true })]);
    expect(c.slots.states[0]).toBe('empty');
    expect(c.slots.states[1]).not.toBe('empty');
  });
});

describe('pose players end to end', () => {
  it('four synthetic kids join, calibrate and the race auto-starts', () => {
    const c = new GameController({ sim: { ...FAST, autoStartSec: 2 } });
    const clock = { t: 0 };
    const ev = drive(c, clock, 12, syntheticPeople);
    expect(types(ev, 'joined')).toHaveLength(4);
    expect(c.slots.states.every((s) => s === 'active' || s === 'ghost')).toBe(true);
    expect(types(ev, 'start')).toHaveLength(1);
  });

  it('does not start the countdown while somebody is still calibrating', () => {
    const c = new GameController({ sim: { ...FAST, autoStartSec: 0.5 } });
    const clock = { t: 0 };
    drive(c, clock, 1.0, () => [stand(0.5, { armsUp: true })]); // entrou, bracos ainda levantados
    expect(c.slots.states[0]).toBe('calibrating');
    expect(c.sim.phase).toBe('lobby');
    drive(c, clock, 2.5, () => [stand(0.5)]);
    expect(c.sim.phase).not.toBe('lobby');
  });

  it('a kid that leaves the frame mid-race is just "away" and comes back', () => {
    const c = new GameController({ sim: { ...FAST, autoStartSec: 1 } });
    const clock = { t: 0 };
    const kid = (t: number) => (t < 2 ? [stand(0.5, { armsUp: true })] : [stand(0.5)]);
    drive(c, clock, 6, kid);
    expect(c.sim.phase).toBe('running');
    const lives = c.sim.players[0]?.lives;
    drive(c, clock, 1.5, () => []);
    expect(c.sim.players[0]?.away).toBe(true);
    drive(c, clock, 0.5, () => [stand(0.52, {}, 99)]);
    expect(c.sim.players[0]?.away).toBe(false);
    expect(c.sim.players[0]?.lives).toBe(lives);
  });

  it('a full race with four synthetic kids reaches the castle and returns to the lobby', () => {
    const c = new GameController({ sim: { ...FAST, autoStartSec: 1 } });
    const clock = { t: 0 };
    const ev = drive(c, clock, 140, syntheticPeople);
    const fin = types(ev, 'finish')[0] as Extract<SimEvent, { type: 'finish' }>;
    expect(fin).toBeDefined();
    expect(fin.ranking.length).toBeGreaterThanOrEqual(1);
    expect(types(ev, 'lobby').length).toBeGreaterThanOrEqual(1);
  });

  it('applies the flip setting to the players', () => {
    const run = (flip: boolean) => {
      const c = new GameController({ sim: FAST });
      c.setFlip(flip);
      const clock = { t: 0 };
      drive(c, clock, 3, (t) => (t < 0.8 ? [stand(0.2, { armsUp: true })] : [stand(0.2)]));
      return c.sim.players[0]?.x as number;
    };
    expect(run(true)).toBeGreaterThan(0.5);
    expect(run(false)).toBeLessThan(0.5);
  });
});

describe('control actions', () => {
  it('start begins the countdown right away', () => {
    const c = new GameController({ sim: FAST, keyboard: true });
    c.keyboard.keyDown('ArrowLeft');
    drive(c, { t: 0 }, 0.1);
    c.control('start');
    expect(c.sim.phase).toBe('countdown');
  });

  it('restart goes back to the lobby and immediately counts down, keeping the players', () => {
    const c = new GameController({ sim: FAST });
    const clock = { t: 0 };
    c.keyboard.keyDown('ArrowLeft');
    drive(c, clock, 5);
    c.control('restart');
    expect(c.sim.phase).toBe('countdown');
    expect(c.sim.joinedCount).toBe(1);
    expect(c.sim.dist).toBe(0);
  });

  it('lobby clears everyone, including slots and keyboard ownership', () => {
    const c = new GameController({ sim: FAST });
    c.keyboard.keyDown('ArrowLeft');
    drive(c, { t: 0 }, 0.2);
    c.control('lobby');
    expect(c.sim.phase).toBe('lobby');
    expect(c.sim.joinedCount).toBe(0);
    expect(c.keyboardSlots.size).toBe(0);
    expect(c.slots.occupied).toBe(0);
  });
});
