import { hash } from './helpers';
import type { TerrainPainters } from './types';

/** Desenha `fn` nas 9 copias deslocadas do tile para a textura repetir sem emenda. */
function wrap(g: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, r: number, fn: () => void): void {
  for (const dx of [-w, 0, w]) {
    for (const dy of [-h, 0, h]) {
      if (x + dx + r < 0 || x + dx - r > w || y + dy + r < 0 || y + dy - r > h) continue;
      g.save(); g.translate(dx, dy); fn(); g.restore();
    }
  }
}

function shard(g: CanvasRenderingContext2D, x: number, y: number, s: number, a: number, fill: string, stroke: string | null): void {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = a + (i / 6) * Math.PI * 2;
    const rr = i % 2 ? s * 0.55 : s;
    g.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 1.25);
  }
  g.closePath();
  g.fillStyle = fill; g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.4; g.stroke(); }
}

/** Chao do planeta alien: poeira lilas com cristais turquesa, crateras e veios de energia; pista metalica com LED neon. */
export const alienTerrain: TerrainPainters = {
  roughness: { ground: 0.85, shoulder: 0.6, road: 0.5, curb: 0.35 },
  ground(g, p) {
    g.fillStyle = p.grassA; g.fillRect(0, 0, 256, 256);
    g.fillStyle = p.grassB; g.fillRect(0, 256, 256, 256);
    // facetas poligonais claras/escuras (low-poly)
    for (let i = 0; i < 90; i++) {
      const x = hash(i * 3) * 256, y = hash(i * 3 + 1) * 512, s = 10 + hash(i * 3 + 2) * 26;
      wrap(g, 256, 512, x, y, s * 1.3, () => shard(g, x, y, s, hash(i + 5) * 6, hash(i + 9) > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(40,0,110,0.14)', null));
    }
    // crateras rasas
    for (let i = 0; i < 9; i++) {
      const x = hash(i * 11 + 4) * 256, y = hash(i * 11 + 5) * 512, r = 12 + hash(i * 11 + 6) * 20;
      wrap(g, 256, 512, x, y, r * 1.3, () => {
        g.fillStyle = 'rgba(50,10,120,0.22)'; g.beginPath(); g.ellipse(x, y, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(210,170,255,0.45)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y - 2, r, r * 0.8, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      });
    }
    // veios de energia turquesa
    g.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const x0 = hash(i * 17 + 1) * 256, y0 = hash(i * 17 + 2) * 512;
      g.strokeStyle = 'rgba(70,240,255,0.30)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y0);
      for (let k = 1; k <= 4; k++) g.lineTo(x0 + (hash(i * 31 + k) - 0.5) * 70, y0 + k * 22);
      g.stroke();
    }
    // cristais turquesa/rosa espalhados (padrao de cristais)
    const cols = ['rgba(70,245,255,0.75)', 'rgba(255,120,225,0.7)', 'rgba(190,255,90,0.6)'];
    for (let i = 0; i < 34; i++) {
      const x = hash(i * 5 + 100) * 256, y = hash(i * 5 + 101) * 512, s = 4 + hash(i * 5 + 102) * 7;
      wrap(g, 256, 512, x, y, s * 1.3, () => shard(g, x, y, s, hash(i) * 6, cols[i % 3] as string, 'rgba(255,255,255,0.55)'));
    }
    // poeira brilhante
    for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(255,255,255,${0.18 + hash(i + 70) * 0.3})`; g.fillRect(hash(i * 2 + 300) * 256, hash(i * 2 + 301) * 512, 1.6, 1.6); }
  },
  road(g, p) {
    g.fillStyle = p.roadAsphalt; g.fillRect(0, 0, 256, 256);
    // placas metalicas com costuras
    for (let r = 0; r < 4; r++) {
      g.fillStyle = r % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.14)';
      g.fillRect(22, r * 64, 212, 64);
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(22, r * 64, 212, 2);
      g.fillStyle = 'rgba(160,140,255,0.18)'; g.fillRect(22, r * 64 + 2, 212, 1);
      g.fillStyle = 'rgba(190,170,255,0.35)';
      for (const x of [30, 226]) for (const y of [8, 56]) g.fillRect(x, r * 64 + y, 3, 3);
    }
    for (let i = 0; i < 180; i++) { g.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)'; g.fillRect(22 + hash(i + 1) * 210, hash(i + 2) * 256, 2, 2); }
    // faixas de LED neon nas bordas
    g.shadowBlur = 9;
    for (const [x, c] of [[14, '#25f4ff'], [237, '#25f4ff']] as const) { g.shadowColor = c; g.fillStyle = c; g.fillRect(x, 0, 5, 256); }
    for (const x of [24, 227]) { g.shadowColor = '#ff2fd1'; g.fillStyle = '#ff2fd1'; for (let y = 0; y < 256; y += 32) g.fillRect(x, y + 4, 3, 16); }
    // faixa central tracejada magenta e guias suaves
    g.shadowColor = '#ff2fd1'; g.fillStyle = '#ff5fe0';
    g.fillRect(125, 22, 6, 86); g.fillRect(125, 150, 6, 86);
    g.shadowBlur = 4; g.shadowColor = '#a66bff'; g.fillStyle = 'rgba(166,107,255,0.55)';
    for (const x of [69, 186]) for (let y = 8; y < 256; y += 64) g.fillRect(x, y, 3, 30);
    g.shadowBlur = 0;
  },
  curb(g, p) {
    // zebras luminosas: ciano e magenta com miolo claro
    g.fillStyle = p.curbRed; g.fillRect(0, 0, 32, 32);
    g.fillStyle = p.curbWhite; g.fillRect(0, 32, 32, 32);
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(8, 4, 16, 24); g.fillRect(8, 36, 16, 24);
  },
};
