import * as THREE from 'three';
import type { WorldKit } from './helpers';
import type { SkyExtras } from './types';

type G2 = CanvasRenderingContext2D;

function bandsPainter(cols: readonly string[], seed: number): (g: G2) => void {
  return (g) => {
    g.fillStyle = cols[0] as string; g.fillRect(0, 0, 512, 256);
    let y = 0, i = 0;
    while (y < 256) {
      const h = 10 + ((Math.sin(seed + i * 12.9) * 43758.5 % 1 + 1) % 1) * 28;
      g.fillStyle = cols[i % cols.length] as string;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= 512; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 4);
      g.lineTo(512, y + h + 6); g.lineTo(0, y + h + 6); g.closePath(); g.fill();
      y += h; i++;
    }
  };
}

function moonPainter(base: string, dark: string, light: string): (g: G2) => void {
  return (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 34; i++) {
      const x = ((Math.sin(i * 12.9) * 43758.5) % 1 + 1) % 1 * 512, y = ((Math.sin(i * 78.2) * 24634.6) % 1 + 1) % 1 * 256, r = 6 + (i % 5) * 7;
      g.fillStyle = dark; g.beginPath(); g.ellipse(x, y, r, r * 0.9, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = light; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y - 1, r, r * 0.9, 0, Math.PI, Math.PI * 2); g.stroke();
    }
  };
}

function ringPainter(inner: number, cols: readonly string[]): (g: G2) => void {
  return (g) => {
    g.clearRect(0, 0, 512, 512);
    for (let r = 256; r > inner * 256; r -= 3) {
      const t = (r / 256 - inner) / (1 - inner);
      const a = (0.35 + 0.6 * Math.abs(Math.sin(r * 0.21))) * Math.min(1, t * 6) * Math.min(1, (1 - t) * 8);
      g.strokeStyle = cols[Math.floor(r / 6) % cols.length] as string;
      g.globalAlpha = Math.max(0, a);
      g.lineWidth = 3.4; g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke();
    }
    g.globalAlpha = 1;
  };
}

function cloudPainter(tints: readonly string[]): (g: G2) => void {
  return (g) => {
    g.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 46; i++) {
      const x = 40 + ((Math.sin(i * 12.9) * 43758.5) % 1 + 1) % 1 * 176, y = 50 + ((Math.sin(i * 78.2) * 24634.6) % 1 + 1) % 1 * 156, r = 30 + (i % 6) * 12;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, tints[i % tints.length] as string); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    }
  };
}

function auroraPainter(g: G2): void {
  g.clearRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 2) {
    const a = 0.25 + 0.75 * Math.abs(Math.sin(x * 0.11) * Math.cos(x * 0.037));
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(60,255,200,0)');
    gr.addColorStop(0.25, `rgba(80,255,190,${0.55 * a})`);
    gr.addColorStop(0.6, `rgba(70,200,255,${0.4 * a})`);
    gr.addColorStop(0.85, `rgba(255,90,225,${0.28 * a})`);
    gr.addColorStop(1, 'rgba(255,90,225,0)');
    g.fillStyle = gr; g.fillRect(x, 0, 2, 128);
  }
}

/** Ceu alien: faixa ciano no horizonte, planetas gigantes com aneis, nebulosas e auroras. Segue a camera. */
export function alienSky(kit: WorldKit): SkyExtras {
  const root = new THREE.Group();
  const glow = kit.glowTexture();
  const tex = (w: number, h: number, draw: (g: G2) => void, repeat = false): THREE.CanvasTexture => kit.canvasTex(w, h, draw, repeat);

  // faixa ciano logo acima do horizonte (ceu: magenta -> ciano no horizonte)
  const bandTex = tex(4, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0.15, 'rgba(255,90,225,0)');
    gr.addColorStop(0.45, 'rgba(255,90,225,0.18)');
    gr.addColorStop(0.7, 'rgba(50,215,255,0.32)');
    gr.addColorStop(0.82, 'rgba(50,225,255,0.5)');
    gr.addColorStop(0.9, 'rgba(50,225,255,0.3)');
    gr.addColorStop(1, 'rgba(70,245,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  });
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(300, 300, 120, 40, 1, true),
    new THREE.MeshBasicMaterial({ map: bandTex, transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  band.position.y = 38; band.renderOrder = -9; band.frustumCulled = false;
  root.add(band);

  // planetas (esfera com faixas + anel opcional + halo)
  const planets: THREE.Mesh[] = [];
  const addPlanet = (r: number, map: THREE.CanvasTexture, glowCol: string, x: number, y: number, z: number, ring: { inner: number; cols: readonly string[]; tilt: number } | null): void => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(r, 22, 14),
      new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 1, fog: false }),
    );
    planets.push(body);
    grp.add(body);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: glowCol, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.scale.setScalar(r * 3.1); halo.position.z = r * 0.2;
    grp.add(halo);
    if (ring) {
      const rt = tex(512, 512, ringPainter(ring.inner, ring.cols));
      const rm = new THREE.Mesh(new THREE.RingGeometry(r * ring.inner * 2.3, r * 2.3, 48, 1), new THREE.MeshBasicMaterial({ map: rt, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
      rm.rotation.x = -Math.PI / 2 + 0.42;
      grp.add(rm);
      grp.rotation.z = ring.tilt;
    }
    root.add(grp);
  };
  addPlanet(36, tex(512, 256, bandsPainter(['#ff8fd8', '#ffb86b', '#ff6fb5', '#ffd9a0', '#d46bff'], 1.3)), '#ff8fd8', -135, 62, 255, { inner: 0.62, cols: ['#ffe2f7', '#ffb0ee', '#9ff5ff'], tilt: 0.32 });
  addPlanet(18, tex(512, 256, moonPainter('#4fe6d8', '#2fb5b8', '#b8fff4')), '#6ff3ff', 150, 40, 245, null);
  addPlanet(10, tex(512, 256, bandsPainter(['#b57bff', '#7a4cff', '#e0b0ff'], 5.1)), '#b57bff', -12, 78, 262, { inner: 0.66, cols: ['#fff0a0', '#ffd0ff'], tilt: -0.5 });

  // nebulosas
  const neb: [string[], number, number, number, number][] = [
    [['rgba(255,60,210,0.9)', 'rgba(130,60,255,0.8)'], 80, 52, 290, 260],
    [['rgba(40,230,255,0.85)', 'rgba(120,80,255,0.7)'], -90, 30, 292, 240],
    [['rgba(255,120,240,0.8)', 'rgba(60,200,255,0.6)'], 20, 70, 296, 220],
  ];
  for (const [tints, x, y, z, s] of neb) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(256, 256, cloudPainter(tints)), transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sp.position.set(x, y, z); sp.scale.setScalar(s);
    root.add(sp);
  }

  // auroras (cortinas com listras que deslizam)
  const auroraTex = tex(256, 128, auroraPainter, true);
  auroraTex.repeat.set(2, 1);
  const am = new THREE.MeshBasicMaterial({ map: auroraTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const curtains: THREE.Mesh[] = [];
  for (const [x, y, z, w, ry] of [[-30, 50, 282, 300, 0.12], [70, 62, 288, 220, -0.2]] as const) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 44), am);
    m.position.set(x, y, z); m.rotation.y = ry;
    curtains.push(m); root.add(m);
  }

  return {
    object: root,
    update(cam, _dusk, time) {
      root.position.copy(cam);
      auroraTex.offset.x = (time * 0.012) % 1;
      curtains.forEach((c, i) => { c.position.y = (i ? 62 : 50) + Math.sin(time * 0.35 + i * 2) * 2.5; });
      planets.forEach((p, i) => { p.rotation.y = time * (0.02 + i * 0.012); });
    },
  };
}
