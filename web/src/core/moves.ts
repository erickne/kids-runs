import { KP, type Person } from './types';
import { MIN_CONF, torsoHeight } from './skeleton';

/** Movimentos especificos exigidos nos encontros com chefes. L/R = lado da TV (espelho), como a crianca se ve. */
export const MOVE = { armL: 1, armR: 2, legL: 4, legR: 8 } as const;
export type MoveId = keyof typeof MOVE;
export const MOVE_IDS = ['armL', 'armR', 'legL', 'legR'] as const;
export type MoveMask = number;

export const maskOf = (...ids: MoveId[]): MoveMask => ids.reduce((m, id) => m | MOVE[id], 0);
export const hasMoves = (active: MoveMask, need: MoveMask): boolean => need !== 0 && (active & need) === need;
export const idsOf = (mask: MoveMask): MoveId[] => MOVE_IDS.filter((id) => (mask & MOVE[id]) !== 0);

export interface MoveConfig {
  readonly waveWindowSec: number;   // janela para medir o balancar
  readonly waveTravel: number;      // vai-e-vem horizontal minimo do pulso (em troncos)
  readonly waveRange: number;       // amplitude minima (em troncos)
  readonly armUp: number;           // pulso acima do ombro por X troncos = braco levantado (conta sem balancar)
  readonly armLow: number;          // pulso ate X troncos abaixo do ombro ainda vale se estiver balancando
  readonly kneeUp: number;          // joelho a no maximo X troncos abaixo do quadril = perna levantada
  readonly kneeGap: number;         // ... e o outro joelho esta pelo menos X troncos mais baixo (agachar nao conta)
  readonly ankleLift: number;       // tornozelo X troncos acima do outro = perna levantada
  readonly latchSec: number;        // o movimento segue "ativo" por X s depois do ultimo quadro valido
}

export const DEFAULT_MOVES: MoveConfig = {
  waveWindowSec: 0.9, waveTravel: 0.7, waveRange: 0.22, armUp: 0.3, armLow: 0.15,
  kneeUp: 0.5, kneeGap: 0.3, ankleLift: 0.35, latchSec: 0.3,
};

interface Sample { readonly t: number; readonly x: number }

const ARMS = [
  { shoulder: KP.leftShoulder, wrist: KP.leftWrist },
  { shoulder: KP.rightShoulder, wrist: KP.rightWrist },
] as const;

/**
 * Detecta, por crianca, qual braco esta levantado/balancando e qual perna esta levantada.
 * O lado e decidido pela posicao dos ombros/quadris na TV (nao pelos rotulos COCO), entao vale com a camera
 * espelhada ou nao.
 */
export class MoveDetector {
  private readonly cfg: MoveConfig;
  private readonly hist: Sample[][] = [[], []];
  private readonly lastOk = [-1e9, -1e9, -1e9, -1e9]; // por bit (armL, armR, legL, legR)
  private t = 0;

  constructor(cfg: Partial<MoveConfig> = {}) { this.cfg = { ...DEFAULT_MOVES, ...cfg }; }

  reset(): void {
    this.hist[0] = []; this.hist[1] = [];
    this.lastOk.fill(-1e9);
  }

  /** Atualiza com a pose atual; devolve a mascara dos movimentos ativos agora. */
  update(person: Person | null, dt: number, flipX: boolean): MoveMask {
    this.t += dt;
    if (!person) { this.hist[0] = []; this.hist[1] = []; return this.mask(); }
    const torso = torsoHeight(person);
    if (torso === null) return this.mask();
    const c = this.cfg;
    const at = (i: number) => { const k = person.kp[i]; return k && k[2] >= MIN_CONF ? k : null; };
    const disp = (x: number) => (flipX ? 1 - x : x);

    // lado de cada braco/perna na TV
    const ls = at(KP.leftShoulder); const rs = at(KP.rightShoulder);
    const lh = at(KP.leftHip); const rh = at(KP.rightHip);
    const leftIsDisplayLeft = ls && rs ? disp(ls[0]) < disp(rs[0]) : lh && rh ? disp(lh[0]) < disp(rh[0]) : !flipX ? false : true;
    const bitArm = (i: 0 | 1) => ((i === 0) === leftIsDisplayLeft ? MOVE.armL : MOVE.armR);
    const bitLeg = (i: 0 | 1) => ((i === 0) === leftIsDisplayLeft ? MOVE.legL : MOVE.legR);
    const slot = (bit: number) => Math.log2(bit);

    ARMS.forEach((a, i) => {
      const s = at(a.shoulder); const w = at(a.wrist);
      const h = this.hist[i] as Sample[];
      if (!s || !w) { h.length = 0; return; }
      const above = (s[1] - w[1]) / torso;              // + = pulso acima do ombro
      h.push({ t: this.t, x: (w[0] - s[0]) / torso });
      while (h.length > 1 && this.t - (h[0] as Sample).t > c.waveWindowSec) h.shift();
      let travel = 0; let lo = Infinity; let hi = -Infinity;
      for (let j = 0; j < h.length; j++) {
        const x = (h[j] as Sample).x;
        if (j > 0) travel += Math.abs(x - (h[j - 1] as Sample).x);
        lo = Math.min(lo, x); hi = Math.max(hi, x);
      }
      const waving = above > -c.armLow && travel >= c.waveTravel && hi - lo >= c.waveRange;
      if (above >= c.armUp || waving) this.lastOk[slot(bitArm(i as 0 | 1))] = this.t;
    });

    const lk = at(KP.leftKnee); const rk = at(KP.rightKnee);
    const la = at(KP.leftAnkle); const ra = at(KP.rightAnkle);
    const legs = [
      { knee: lk, ankle: la, hip: lh, otherKnee: rk, otherAnkle: ra, otherHip: rh },
      { knee: rk, ankle: ra, hip: rh, otherKnee: lk, otherAnkle: la, otherHip: lh },
    ] as const;
    legs.forEach((g, i) => {
      let up = false;
      if (g.knee && g.hip) {
        const mine = (g.knee[1] - g.hip[1]) / torso;
        const other = g.otherKnee && g.otherHip ? (g.otherKnee[1] - g.otherHip[1]) / torso : null;
        up = mine <= c.kneeUp && (other === null || other - mine >= c.kneeGap);
      }
      if (!up && g.ankle && g.otherAnkle) up = (g.otherAnkle[1] - g.ankle[1]) / torso >= c.ankleLift;
      if (up) this.lastOk[slot(bitLeg(i as 0 | 1))] = this.t;
    });
    return this.mask();
  }

  private mask(): MoveMask {
    let m = 0;
    for (let i = 0; i < 4; i++) if (this.t - (this.lastOk[i] as number) <= this.cfg.latchSec) m |= 1 << i;
    return m;
  }
}
