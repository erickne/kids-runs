import { KP, type Person } from '../core/types';

/** Funcoes puras (sem Three) que traduzem o corpo da crianca em parametros do boneco. */

/** relHip (em unidades de tronco; positivo = quadril desceu) onde o boneco comeca a agachar. */
export const CROUCH_START = 0.04;
/** relHip onde o agachamento esta completo. O gatilho do jogo (0.2) ja passa de 50%. */
export const CROUCH_FULL = 0.3;
/** Inclinacao lateral maxima do tronco (rad). */
export const MAX_LEAN = 0.45;
/** Confianca minima dos keypoints usados na inclinacao. */
export const LEAN_MIN_CONF = 0.3;
/** Peso da linha dos ombros quando o quadril nao aparece (ela exagera menos que o eixo do tronco). */
const SHOULDER_LINE_WEIGHT = 0.6;

/** Comprimentos do boneco (coxa/canela). */
export const THIGH = 0.3;
export const SHIN = 0.28;
/** Quanto o quadril do boneco pode descer no agachamento total (m). */
export const CROUCH_DROP = 0.3;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Agachamento contínuo 0..1 a partir do deslocamento relativo do quadril. */
export function crouchAmount(relHip: number): number {
  return clamp((relHip - CROUCH_START) / (CROUCH_FULL - CROUCH_START), 0, 1);
}

export interface BodyPose {
  /** rotation.z do rig (rad). Positivo leva o topo do boneco para -x do mundo (direita da tela). */
  readonly lean: number;
}

/**
 * Inclinacao lateral do tronco. Mundo: a camera olha para +z, entao a direita da tela e -x;
 * sx(x) = flipX ? x : -x converte dx da imagem em dx de mundo. O eixo "para cima" do tronco
 * (quadril -> ombros) com dx de mundo `d` e altura `h` pede rotation.z = atan2(-d, h),
 * pois rotation.z positivo leva um vetor que aponta para cima na direcao -x.
 */
export function bodyPose(person: Person | null, flipX: boolean): BodyPose {
  if (!person) return { lean: 0 };
  const sx = (x: number): number => (flipX ? x : -x);
  const ok = (i: number): boolean => (person.kp[i]?.[2] ?? 0) >= LEAN_MIN_CONF;
  const kp = (i: number) => person.kp[i] as readonly [number, number, number];

  if (!ok(KP.leftShoulder) || !ok(KP.rightShoulder)) return { lean: 0 };
  const ls = kp(KP.leftShoulder);
  const rs = kp(KP.rightShoulder);
  const hips = [KP.leftHip, KP.rightHip].filter(ok).map(kp);

  let raw: number;
  if (hips.length > 0) {
    const mx = (ls[0] + rs[0]) / 2;
    const my = (ls[1] + rs[1]) / 2;
    const hx = hips.reduce((a, h) => a + h[0], 0) / hips.length;
    const hy = hips.reduce((a, h) => a + h[1], 0) / hips.length;
    const up = hy - my; // imagem: y cresce para baixo; ombros acima do quadril => up > 0
    if (up < 1e-3) return { lean: 0 }; // de cabeca para baixo / dados incoerentes
    raw = Math.atan2(-sx(mx - hx), up);
  } else {
    // sem quadril: a normal da linha dos ombros aponta para "cima" do tronco
    let dx = rs[0] - ls[0];
    let dy = rs[1] - ls[1];
    if (dx < 0) { dx = -dx; dy = -dy; }
    if (dx < 1e-3) return { lean: 0 };
    raw = Math.atan2(-sx(dy), dx) * SHOULDER_LINE_WEIGHT;
  }
  return { lean: clamp(raw, -MAX_LEAN, MAX_LEAN) + 0 };
}

export interface LegAngles {
  /** rotation.z da coxa (rad), magnitude; o chamador aplica o sinal do lado (para fora). */
  readonly upper: number;
  /** rotation.z da canela relativa a coxa (rad), sinal oposto ao da coxa (joelho dobra). */
  readonly lower: number;
}

const legHeight = (phi: number): number => THIGH * Math.cos(phi) + SHIN * Math.sqrt(1 - Math.min(1, (THIGH * Math.sin(phi)) / SHIN) ** 2);

/**
 * IK simples no plano frontal: o quadril desce `drop` e o pe continua no chao, na vertical do
 * quadril. Coxa abre `phi` para fora, canela volta `psi` com sin(psi) = THIGH*sin(phi)/SHIN.
 * altura = THIGH*cos(phi) + SHIN*cos(psi) = THIGH+SHIN-drop (resolvido por bissecao).
 */
export function legIK(drop: number): LegAngles {
  const d = clamp(drop, 0, CROUCH_DROP);
  if (d <= 0) return { upper: 0, lower: 0 };
  const target = THIGH + SHIN - d;
  let lo = 0;
  let hi = Math.asin(SHIN / THIGH);
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (legHeight(mid) > target) lo = mid; else hi = mid;
  }
  const phi = (lo + hi) / 2;
  const psi = Math.asin(clamp((THIGH * Math.sin(phi)) / SHIN, -1, 1));
  return { upper: phi, lower: -(phi + psi) };
}
