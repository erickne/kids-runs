import { describe, expect, it } from 'vitest';
import { backoffMs, encodeFrame, parseServerMessage, wsUrl } from '../src/shared/net';
import { stand } from './helpers';

const poses = (over: Record<string, unknown> = {}) => JSON.stringify({
  type: 'poses', seq: 1, t: 10, infer_ms: 5, dropped: 0, w: 640, h: 360,
  people: [{ id: 3, kp: stand(0.5).kp, box: [0.1, 0.1, 0.9, 0.9] }], ...over,
});

describe('parseServerMessage', () => {
  it('accepts a well formed poses message', () => {
    const m = parseServerMessage(poses());
    expect(m?.type).toBe('poses');
    if (m?.type === 'poses') {
      expect(m.people).toHaveLength(1);
      expect(m.people[0]?.kp).toHaveLength(17);
    }
  });

  it('drops malformed people but keeps the message', () => {
    const m = parseServerMessage(poses({ people: [{ id: 1, kp: [[0, 0, 1]], box: [0, 0, 1, 1] }, 'lixo', null] }));
    expect(m?.type === 'poses' && m.people).toEqual([]);
  });

  it.each([
    ['not json', 'oops'], ['array', '[1]'], ['null', 'null'], ['unknown type', '{"type":"x"}'],
    ['missing fields', '{"type":"poses"}'], ['NaN seq', poses({ seq: 'a' })], ['people not array', poses({ people: 5 })],
    ['bad settings', '{"type":"settings","flipX":"yes"}'], ['bad control', '{"type":"control","action":"explode"}'],
  ])('rejects %s', (_n, raw) => {
    expect(parseServerMessage(raw)).toBeNull();
  });

  it('parses settings, control, stats and error', () => {
    expect(parseServerMessage('{"type":"settings","flipX":false,"showSkeleton":true}')).toEqual({ type: 'settings', flipX: false, showSkeleton: true });
    expect(parseServerMessage('{"type":"control","action":"start"}')).toEqual({ type: 'control', action: 'start' });
    expect(parseServerMessage('{"type":"stats","fps":20,"rtt":null}')).toEqual({ type: 'stats', fps: 20, rtt: null });
    expect(parseServerMessage('{"type":"error","message":"x"}')).toEqual({ type: 'error', message: 'x' });
  });
});

describe('wsUrl / encodeFrame / backoff', () => {
  it('uses wss on https and ws on http', () => {
    expect(wsUrl('/ws/view', { protocol: 'https:', host: 'amber.ts.net' })).toBe('wss://amber.ts.net/ws/view');
    expect(wsUrl('/ws/camera', { protocol: 'http:', host: 'localhost:8000' })).toBe('ws://localhost:8000/ws/camera');
  });

  it('encodes the 12-byte big-endian header expected by the server', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2]).buffer;
    const out = new DataView(encodeFrame(258, 1234.5, jpeg));
    expect(out.byteLength).toBe(16);
    expect(out.getUint32(0, false)).toBe(258);
    expect(out.getFloat64(4, false)).toBe(1234.5);
    expect(out.getUint8(12)).toBe(0xff);
    expect(out.getUint8(15)).toBe(2);
  });

  it('backs off exponentially up to 3 s', () => {
    expect([0, 1, 2, 3, 4, 9].map(backoffMs)).toEqual([400, 800, 1600, 3000, 3000, 3000]);
  });
});

describe('assinatura de cor (sig)', () => {
  const kp = Array.from({ length: 17 }, () => [0.5, 0.5, 0.9]);
  const msg = (sig: unknown) => JSON.stringify({ type: 'poses', seq: 1, t: 0, w: 640, h: 480, people: [{ id: 1, kp, box: [0, 0, 1, 1], sig }] });

  it('repassa o sig bem formado', () => {
    const m = parseServerMessage(msg([120, 150, 130]));
    expect(m && m.type === 'poses' ? m.people[0]?.sig : null).toEqual([120, 150, 130]);
  });

  it('ignora sig malformado sem descartar a pessoa', () => {
    const m = parseServerMessage(msg(['x', 1, 2]));
    expect(m && m.type === 'poses' ? m.people[0]?.id : null).toBe(1);
    expect(m && m.type === 'poses' ? m.people[0]?.sig : 'x').toBeUndefined();
  });
});

describe('mensagem de fonte', () => {
  it('le a fonte ativa e as opcoes', () => {
    const m = parseServerMessage(JSON.stringify({ type: 'source', source: 'webcam', options: ['camera', 'webcam'], webcam: null }));
    expect(m).toEqual({ type: 'source', source: 'webcam', options: ['camera', 'webcam'] });
  });
  it('descarta mensagem de fonte mal formada', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'source', source: 1, options: [] }))).toBeNull();
  });
});
