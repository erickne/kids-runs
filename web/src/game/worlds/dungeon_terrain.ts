import { hash } from './helpers';
import type { TerrainPainters, WorldPalette } from './types';

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

/** Lajes de pedra com fileiras deslocadas, rachaduras e manchas. */
function flags(g: CanvasRenderingContext2D, w: number, h: number, cols: number, rows: number, base: string, mortar: string, seed: number): void {
  g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  const cw = w / cols, ch = h / rows, gap = 4;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? cw / 2 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off, y = r * ch;
      g.fillStyle = shade(base, 0.86 + hash(seed + r * 13 + c * 5) * 0.3);
      g.fillRect(x + gap / 2, y + gap / 2, cw - gap, ch - gap);
      g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x + gap / 2, y + gap / 2, cw - gap, 3);
      g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(x + gap / 2, y + ch - gap / 2 - 3, cw - gap, 3);
      if (hash(seed + r * 7 + c * 17 + 2) > 0.8) {
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5; g.beginPath();
        g.moveTo(x + cw * 0.2, y + ch * 0.3); g.lineTo(x + cw * 0.45, y + ch * 0.55); g.lineTo(x + cw * 0.6, y + ch * 0.5); g.stroke();
      }
    }
  }
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color; g.beginPath();
  for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r; const a = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

/** Chao da masmorra: lajes escuras; pista de lajes claras com fio de ouro e estrelinhas; zebras de tijolos. */
export const dungeonTerrain: TerrainPainters = {
  ground(g, p: WorldPalette) {
    flags(g, 256, 512, 5, 10, p.grassA, '#1a1428', 5);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = hash(i) > 0.5 ? 'rgba(120,200,90,0.16)' : 'rgba(0,0,0,0.16)';
      g.beginPath(); g.ellipse(hash(i * 3 + 1) * 256, hash(i * 3 + 2) * 512, 3 + hash(i + 5) * 9, 2 + hash(i + 9) * 5, hash(i) * 3, 0, Math.PI * 2); g.fill();
    }
  },
  road(g, p) {
    // 256 px = 9.2 m de largura e 16 m de comprimento
    flags(g, 256, 256, 3, 6, p.roadAsphalt, '#2f2745', 21);
    g.fillStyle = '#ffd24a';
    for (let y = 0; y < 256; y += 64) g.fillRect(124, y + 10, 8, 30);
    for (const x of [16, 240]) g.fillRect(x - 3, 0, 6, 256);
    star(g, 128, 160, 14, '#ffe07a');
    star(g, 128, 32, 14, '#ffe07a');
  },
  curb(g, p) {
    g.fillStyle = p.curbRed; g.fillRect(0, 0, 32, 32);
    g.fillStyle = p.curbWhite; g.fillRect(0, 32, 32, 32);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, 0, 32, 4); g.fillRect(0, 32, 32, 4);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 28, 32, 4); g.fillRect(0, 60, 32, 4);
    g.fillStyle = '#ffe07a'; g.beginPath(); g.arc(16, 16, 4, 0, Math.PI * 2); g.fill();
  },
  roughness: { ground: 0.95, shoulder: 0.95, road: 0.8, curb: 0.6 },
};
