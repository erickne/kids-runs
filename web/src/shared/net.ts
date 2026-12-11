import type { Person, ServerMessage } from '../core/types';

export function wsUrl(path: string, loc: Pick<Location, 'protocol' | 'host'> = location): string {
  return `${loc.protocol === 'https:' ? 'wss:' : 'ws:'}//${loc.host}${path}`;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parsePerson(raw: unknown): Person | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (!isNum(o.id) || !Array.isArray(o.kp) || o.kp.length !== 17 || !Array.isArray(o.box) || o.box.length !== 4) return null;
  const kp = o.kp.map((k) => (Array.isArray(k) && k.length === 3 && k.every(isNum) ? ([k[0], k[1], k[2]] as const) : null));
  if (kp.some((k) => k === null)) return null;
  if (!o.box.every(isNum)) return null;
  const base = { id: o.id, kp: kp as Person['kp'], box: [o.box[0], o.box[1], o.box[2], o.box[3]] as Person['box'] };
  // assinatura de cor do torso (opcional): so aceita se vier bem formada
  const s = o.sig;
  if (Array.isArray(s) && s.length === 3 && s.every(isNum)) return { ...base, sig: [s[0], s[1], s[2]] as [number, number, number] };
  return base;
}

/** Valida e converte uma mensagem JSON do servidor. Devolve null se estiver mal formada. */
export function parseServerMessage(text: string): ServerMessage | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case 'poses': {
      if (!isNum(m.seq) || !isNum(m.t) || !isNum(m.w) || !isNum(m.h) || !Array.isArray(m.people)) return null;
      const people = m.people.map(parsePerson).filter((p): p is Person => p !== null);
      return {
        type: 'poses', seq: m.seq, t: m.t, infer_ms: isNum(m.infer_ms) ? m.infer_ms : 0, dropped: isNum(m.dropped) ? m.dropped : 0,
        w: m.w, h: m.h, people,
      };
    }
    case 'settings':
      return typeof m.flipX === 'boolean' ? { type: 'settings', flipX: m.flipX, showSkeleton: m.showSkeleton !== false } : null;
    case 'source':
      return typeof m.source === 'string' && Array.isArray(m.options) && m.options.every((o) => typeof o === 'string')
        ? { type: 'source', source: m.source, options: m.options as string[] } : null;
    case 'control':
      return m.action === 'start' || m.action === 'restart' || m.action === 'lobby' ? { type: 'control', action: m.action } : null;
    case 'stats':
      return { type: 'stats', fps: isNum(m.fps) ? m.fps : null, rtt: isNum(m.rtt) ? m.rtt : null };
    case 'error':
      return typeof m.message === 'string' ? { type: 'error', message: m.message } : null;
    default:
      return null;
  }
}

/** Cabecalho do quadro enviado pelo celular (ver server/app/protocol.py). */
export function encodeFrame(seq: number, tMs: number, jpeg: ArrayBuffer): ArrayBuffer {
  const out = new ArrayBuffer(12 + jpeg.byteLength);
  const view = new DataView(out);
  view.setUint32(0, seq >>> 0, false);
  view.setFloat64(4, tMs, false);
  new Uint8Array(out, 12).set(new Uint8Array(jpeg));
  return out;
}

export const backoffMs = (attempt: number): number => Math.min(3000, 400 * 2 ** Math.min(attempt, 4));

export interface SocketHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onText?: (text: string) => void;
  onBinary?: (data: ArrayBuffer) => void;
}

/** WebSocket com reconexao automatica (o servidor pode reiniciar durante o teste). */
export class ReconnectingSocket {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly path: string, private readonly handlers: SocketHandlers) {}

  get isOpen(): boolean { return this.ws?.readyState === WebSocket.OPEN; }
  get bufferedAmount(): number { return this.ws?.bufferedAmount ?? 0; }

  connect(): void {
    this.closed = false;
    const ws = new WebSocket(wsUrl(this.path));
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => { this.attempt = 0; this.handlers.onOpen?.(); };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') this.handlers.onText?.(ev.data);
      else this.handlers.onBinary?.(ev.data as ArrayBuffer);
    };
    ws.onclose = () => {
      this.handlers.onClose?.();
      if (!this.closed) this.timer = setTimeout(() => this.connect(), backoffMs(this.attempt++));
    };
    ws.onerror = () => ws.close();
  }

  send(data: string | ArrayBuffer): boolean {
    if (!this.isOpen) return false;
    this.ws?.send(data);
    return true;
  }

  sendJson(obj: unknown): boolean { return this.send(JSON.stringify(obj)); }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.ws?.close();
  }
}
