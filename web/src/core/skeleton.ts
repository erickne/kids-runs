import { KP, type Person } from './types';

export const MIN_CONF = 0.3;

export interface Point { readonly x: number; readonly y: number }

function pt(p: Person, i: number, minConf = MIN_CONF): Point | null {
  const k = p.kp[i];
  if (!k || k[2] < minConf) return null;
  return { x: k[0], y: k[1] };
}

function mid(a: Point | null, b: Point | null): Point | null {
  if (a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return a ?? b;
}

export function hipCenter(p: Person): Point | null {
  return mid(pt(p, KP.leftHip), pt(p, KP.rightHip));
}

export function shoulderCenter(p: Person): Point | null {
  return mid(pt(p, KP.leftShoulder), pt(p, KP.rightShoulder));
}

/** Distancia ombro->quadril (unidade de escala do corpo). */
export function torsoHeight(p: Person): number | null {
  const s = shoulderCenter(p);
  const h = hipCenter(p);
  if (!s || !h) return null;
  const d = Math.hypot(h.x - s.x, h.y - s.y);
  return d > 1e-4 ? d : null;
}

/** Posicao horizontal do corpo na imagem: quadril, senao ombros, senao centro da caixa. */
export function bodyX(p: Person): number {
  return (hipCenter(p) ?? shoulderCenter(p))?.x ?? (p.box[0] + p.box[2]) / 2;
}

/** Os dois pulsos claramente acima dos ombros (gesto de "entrar no jogo"). */
export function armsRaised(p: Person): boolean {
  const ls = pt(p, KP.leftShoulder);
  const rs = pt(p, KP.rightShoulder);
  const lw = pt(p, KP.leftWrist);
  const rw = pt(p, KP.rightWrist);
  const torso = torsoHeight(p);
  if (!ls || !rs || !lw || !rw || torso === null) return false;
  const margin = 0.2 * torso;
  return lw.y < ls.y - margin && rw.y < rs.y - margin;
}
