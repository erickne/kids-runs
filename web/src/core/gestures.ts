import { bodyX, hipCenter, torsoHeight } from './skeleton';
import type { Person } from './types';

export interface GestureConfig {
  readonly jumpEnter: number;      // quadril sobe > X do tronco
  readonly jumpExit: number;
  readonly crouchEnter: number;    // quadril desce > X do tronco
  readonly crouchExit: number;
  readonly crouchHoldSec: number;  // debounce: so agacha apos X s
  readonly jumpCooldownSec: number;
  readonly calibrationFrames: number;
  readonly hipRate: number;        // suavizacao do quadril (1/s)
  readonly xRate: number;          // suavizacao do x (1/s)
  readonly adaptRate: number;      // adaptacao lenta da referencia em pe (1/s)
  readonly flipX: boolean;
  readonly margin: number;         // margem "fora da pista" nas bordas da imagem
}

export const DEFAULT_GESTURES: GestureConfig = {
  jumpEnter: 0.12, jumpExit: 0.06, crouchEnter: 0.2, crouchExit: 0.1,
  crouchHoldSec: 0.1, jumpCooldownSec: 0.25, calibrationFrames: 12,
  hipRate: 25, xRate: 14, adaptRate: 0.15, flipX: true, margin: 0.05,
};

export type Posture = 'stand' | 'jump' | 'crouch';

export interface GestureOutput {
  readonly present: boolean;
  readonly calibrated: boolean;
  readonly x: number;            // 0..1 na pista (0 = esquerda da TV)
  readonly outOfZone: boolean;
  readonly jumpStart: boolean;   // pulso: so no quadro em que o pulo comeca
  readonly crouching: boolean;
  readonly posture: Posture;
  readonly relHip: number;       // deslocamento do quadril em tronco (neg = subiu)
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (prev: number, next: number, rate: number, dt: number) => prev + (next - prev) * (1 - Math.exp(-rate * dt));

export class GestureTracker {
  private cfg: GestureConfig;
  private samplesHip: number[] = [];
  private samplesTorso: number[] = [];
  private baseHip = 0;
  private baseTorso = 0;
  private calibrated = false;
  private hipY: number | null = null;
  private x = 0.5;
  private rawXInit = false;
  private posture: Posture = 'stand';
  private crouchTimer = 0;
  private cooldown = 0;
  private outOfZone = false;
  private relHip = 0;

  constructor(cfg: Partial<GestureConfig> = {}) {
    this.cfg = { ...DEFAULT_GESTURES, ...cfg };
  }

  get isCalibrated(): boolean { return this.calibrated; }
  get lastX(): number { return this.x; }

  setFlip(flipX: boolean): void { this.cfg = { ...this.cfg, flipX }; }

  /** Recomeca a coleta da referencia em pe (crianca deve estar parada, bracos abaixados). */
  beginCalibration(): void {
    this.samplesHip = [];
    this.samplesTorso = [];
    this.calibrated = false;
    this.posture = 'stand';
    this.hipY = null;
    this.relHip = 0;
  }

  /** Restaura referencia ja conhecida (reconexao apos perder o tracking). */
  retainCalibration(): void {
    this.hipY = null;
    this.posture = 'stand';
    this.crouchTimer = 0;
  }

  /** Acompanha so a posicao lateral (ex.: durante a espera pela calibracao). */
  followOnly(person: Person | null, dt: number): GestureOutput {
    if (!person) return this.out(false, false);
    this.updateX(person, dt);
    return this.out(true, false);
  }

  private updateX(person: Person, dt: number): void {
    const roadX = this.toRoad(bodyX(person));
    this.x = this.rawXInit ? smooth(this.x, roadX.x, this.cfg.xRate, dt) : roadX.x;
    this.rawXInit = true;
    this.outOfZone = roadX.out;
  }

  update(person: Person | null, dt: number): GestureOutput {
    if (!person) return this.out(false, false);
    this.updateX(person, dt);

    const hip = hipCenter(person);
    const torso = torsoHeight(person);
    if (!hip || torso === null) return this.out(true, false);

    if (!this.calibrated) {
      this.samplesHip.push(hip.y);
      this.samplesTorso.push(torso);
      if (this.samplesHip.length >= this.cfg.calibrationFrames) {
        this.baseHip = median(this.samplesHip);
        this.baseTorso = median(this.samplesTorso);
        this.calibrated = true;
        this.hipY = this.baseHip;
      }
      return this.out(true, false);
    }

    this.hipY = this.hipY === null ? hip.y : smooth(this.hipY, hip.y, this.cfg.hipRate, dt);
    this.relHip = (this.hipY - this.baseHip) / this.baseTorso;
    this.cooldown = Math.max(0, this.cooldown - dt);

    let jumpStart = false;
    switch (this.posture) {
      case 'stand':
        if (this.relHip <= -this.cfg.jumpEnter && this.cooldown === 0) {
          this.posture = 'jump';
          jumpStart = true;
          this.crouchTimer = 0;
        } else if (this.relHip >= this.cfg.crouchEnter) {
          this.crouchTimer += dt;
          if (this.crouchTimer >= this.cfg.crouchHoldSec) this.posture = 'crouch';
        } else {
          this.crouchTimer = 0;
          // referencia acompanha lentamente a crianca parada (deriva de camera/postura)
          if (Math.abs(this.relHip) < this.cfg.jumpExit) {
            this.baseHip = smooth(this.baseHip, this.hipY, this.cfg.adaptRate, dt);
          }
        }
        break;
      case 'jump':
        if (this.relHip > -this.cfg.jumpExit) {
          this.posture = 'stand';
          this.cooldown = this.cfg.jumpCooldownSec;
          this.crouchTimer = 0;
        }
        break;
      case 'crouch':
        if (this.relHip < this.cfg.crouchExit) {
          this.posture = 'stand';
          this.crouchTimer = 0;
        }
        break;
    }
    return this.out(true, true, jumpStart);
  }

  private toRoad(rawX: number): { x: number; out: boolean } {
    const x = this.cfg.flipX ? 1 - rawX : rawX;
    const m = this.cfg.margin;
    const out = x < m || x > 1 - m;
    return { x: clamp01((x - m) / (1 - 2 * m)), out };
  }

  private out(present: boolean, hasHip: boolean, jumpStart = false): GestureOutput {
    return {
      present,
      calibrated: this.calibrated,
      x: this.x,
      outOfZone: this.outOfZone,
      jumpStart,
      crouching: hasHip && this.posture === 'crouch',
      posture: hasHip ? this.posture : 'stand',
      relHip: this.relHip,
    };
  }
}
