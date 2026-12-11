import { NO_INPUT, type PlayerInput } from './sim';
import { MAX_PLAYERS } from './types';

export interface KeyBinding {
  readonly left: string; readonly right: string; readonly jump: string; readonly crouch: string;
  /** movimentos dos chefes: braco esq., braco dir., perna esq., perna dir. */
  readonly moves: readonly [string, string, string, string];
}

/** Teclado para testar sem camera: 4 jogadores com teclas distintas. */
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', crouch: 'ArrowDown', moves: ['Digit1', 'Digit2', 'Digit3', 'Digit4'] },
  { left: 'KeyA', right: 'KeyD', jump: 'KeyW', crouch: 'KeyS', moves: ['KeyQ', 'KeyH', 'KeyY', 'KeyV'] },
  { left: 'KeyJ', right: 'KeyL', jump: 'KeyI', crouch: 'KeyK', moves: ['KeyU', 'KeyO', 'KeyT', 'KeyG'] },
  { left: 'Numpad4', right: 'Numpad6', jump: 'Numpad8', crouch: 'Numpad5', moves: ['Numpad7', 'Numpad9', 'Numpad1', 'Numpad3'] },
];

export class KeyboardInput {
  private readonly down = new Set<string>();
  private readonly jumpQueued: boolean[] = Array.from({ length: MAX_PLAYERS }, () => false);
  private readonly x: number[] = Array.from({ length: MAX_PLAYERS }, () => 0.5);
  private readonly touchedSlots = new Set<number>();

  constructor(private readonly speed = 1.1, private readonly bindings: readonly KeyBinding[] = KEY_BINDINGS) {}

  keyDown(code: string, repeat = false): boolean {
    const slot = this.slotOf(code);
    if (slot < 0) return false;
    this.touchedSlots.add(slot);
    if (!repeat && !this.down.has(code) && this.bindings[slot]?.jump === code) this.jumpQueued[slot] = true;
    this.down.add(code);
    return true;
  }

  keyUp(code: string): void { this.down.delete(code); }
  releaseAll(): void { this.down.clear(); }

  private slotOf(code: string): number {
    return this.bindings.findIndex((b) => b.left === code || b.right === code || b.jump === code || b.crouch === code || b.moves.includes(code));
  }

  /** Slots em que alguem apertou alguma tecla desde a ultima chamada. */
  takeTouched(): number[] {
    const out = [...this.touchedSlots];
    this.touchedSlots.clear();
    return out;
  }

  setX(slot: number, x: number): void { this.x[slot] = x; }

  step(slot: number, dt: number): PlayerInput {
    const b = this.bindings[slot];
    if (!b) return NO_INPUT;
    const dir = (this.down.has(b.right) ? 1 : 0) - (this.down.has(b.left) ? 1 : 0);
    const nx = Math.min(1, Math.max(0, (this.x[slot] as number) + dir * this.speed * dt));
    this.x[slot] = nx;
    const jump = this.jumpQueued[slot] === true;
    this.jumpQueued[slot] = false;
    const moves = b.moves.reduce((m, code, i) => (this.down.has(code) ? m | (1 << i) : m), 0);
    return { present: true, x: nx, jumpStart: jump, crouching: this.down.has(b.crouch), moves };
  }
}
