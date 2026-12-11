import * as THREE from 'three';
import type { GameSim, SimEvent } from '../core/sim';
import type { SlotFrame } from '../core/slots';
import { Particles, Pulses, Sky, SpeedLines, canvasTex } from './effects';
import { toWorldX } from './palette';
import { BossView, type BossFx } from './bossview';
import { Puppet } from './puppet';
import { buildEntity, type Item } from './worlds/entities';
import { WorldKit, smooth } from './worlds/helpers';
import { getTheme } from './worlds/index';
import { DEFAULT_WORLD, type WorldId } from './worlds/ids';
import { Terrain } from './worlds/terrain';
import { SCENERY_SP, type DecorPiece, type Scenery, type SkyExtras, type WorldTheme } from './worlds/types';

const VIEW_AHEAD = 170;
const VIEW_BEHIND = 14;
const MAX_BLOBS = 96;

/**
 * Cena 3D do jogo. Toda a APARENCIA (ceu, chao, cenario, obstaculos, itens, largada/chegada, ambiente) vem
 * de um WorldTheme (worlds/); aqui ficam apenas a camera, a luz, os jogadores, as particulas e o ciclo de quadro.
 */
export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 400);
  /** particulas opacas (poeira, confete) e brilhantes (faiscas, fogos) */
  readonly particles = new Particles(700, false);
  readonly glow = new Particles(700, true);
  private readonly pulses = new Pulses();
  private readonly speedLines = new SpeedLines();
  private readonly bossFx: BossFx = { particles: this.particles, glow: this.glow, pulses: this.pulses };
  private bosses: BossView[] = [];
  private readonly puppets: Puppet[];
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly blobs: THREE.InstancedMesh;
  private readonly maxAniso: number;
  // ---- estado do mundo ativo (recriado em setWorld)
  private _world: WorldId = DEFAULT_WORLD;
  private theme!: WorldTheme;
  private kit: WorldKit | null = null;
  private terrain: Terrain | null = null;
  private scenery: Scenery | null = null;
  private sky: Sky | null = null;
  private skyExtras: SkyExtras | null = null;
  private scnBase = Number.NaN;
  private items: Item[] = [];
  private pieces: DecorPiece[] = [];
  private anchorZ = 0;
  private builtFor: unknown = null;
  private shake = 0;
  private camX = 0;
  private fov = 62;
  private finishBlend = 0;
  private fwTimer = 0;
  private dustT = 0;
  private moteT = 0;
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly cA = new THREE.Color();
  private readonly cB = new THREE.Color();
  private readonly tmpO = new THREE.Object3D();
  private readonly lightRight = new THREE.Vector3();
  private readonly lightUp = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.scene.fog = new THREE.Fog('#c9efff', 70, 250);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#6fae5a', 1.05);
    this.sun = new THREE.DirectionalLight('#fff3d6', 1.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    // sombras redondas sob itens flutuantes
    const blobTex = canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(20,10,40,0.55)'); r.addColorStop(0.6, 'rgba(20,10,40,0.25)'); r.addColorStop(1, 'rgba(20,10,40,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    }, false);
    const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }), MAX_BLOBS);
    this.blobs.frustumCulled = false; this.blobs.count = 0; this.blobs.renderOrder = 2;
    this.scene.add(this.blobs);
    this.scene.add(this.particles.points, this.glow.points, this.pulses.group, this.speedLines.lines);

    this.puppets = [0, 1, 2, 3].map((s) => new Puppet(s));
    this.puppets.forEach((p) => this.scene.add(p.group));
    this.applyTheme(getTheme(DEFAULT_WORLD));
  }

  /** Mundo ativo. */
  get world(): WorldId { return this._world; }

  /**
   * Troca o mundo tematico (ceu, chao, cenario, obstaculos, itens, largada/chegada). Idempotente; seguro entre
   * partidas (lobby) ou no meio do jogo: libera tudo do tema anterior e reconstroi a pista no proximo quadro.
   */
  setWorld(id: WorldId): void {
    if (id === this._world && this.kit) return;
    this.applyTheme(getTheme(id));
  }

  private applyTheme(theme: WorldTheme): void {
    this.teardown();
    this.theme = theme;
    this._world = theme.id;
    const kit = new WorldKit(theme.palette.turbo);
    this.kit = kit;
    this.terrain = new Terrain(theme, this.maxAniso);
    this.scene.add(this.terrain.group);
    this.scenery = theme.buildScenery(kit);
    this.scene.add(this.scenery.object);
    this.sky = new Sky(theme.palette, theme.sky);
    this.scene.add(this.sky.group);
    if (theme.skyExtras) { this.skyExtras = theme.skyExtras(kit); this.sky.group.add(this.skyExtras.object); }
    const fog = this.scene.fog as THREE.Fog;
    fog.near = theme.light.fogNear; fog.far = theme.light.fogFar;
    fog.color.set(theme.palette.skyHorizonDay);
    this.scnBase = Number.NaN;
    this.builtFor = null;           // forca a reconstrucao da pista no proximo render
    this.fov = theme.camera.baseFov;
  }

  /** Libera tudo que pertence ao tema atual (nada vaza entre trocas). */
  private teardown(): void {
    this.releaseTrack();
    this.terrain?.dispose(); this.terrain = null;
    if (this.scenery) { this.kit?.release(this.scenery.object); this.scenery = null; }
    this.sky?.dispose(); this.sky = null; this.skyExtras = null;
    this.kit?.dispose(); this.kit = null;
  }

  private releaseTrack(): void {
    const kit = this.kit;
    for (const { obj } of this.items) kit?.release(obj);
    for (const p of this.pieces) kit?.release(p.object);
    this.items = []; this.pieces = [];
    for (const b of this.bosses) b.dispose();
    this.bosses = [];
  }

  /** (Re)constroi os objetos da pista quando a pista muda (nova rodada) ou o mundo troca. */
  private ensureTrack(sim: GameSim): void {
    if (this.builtFor === sim.track) return;
    const kit = this.kit as WorldKit, theme = this.theme;
    this.releaseTrack();
    this.items = sim.track.entities.map((e) => buildEntity(theme, kit, e));
    for (const { obj } of this.items) this.scene.add(obj);
    this.builtFor = sim.track;
    const len = sim.track.config.length;
    const goal = theme.buildGoal(kit, len);
    this.pieces = [theme.buildStart(kit), goal];
    if (theme.buildRoadside) this.pieces.push(theme.buildRoadside(kit, len));
    for (const p of this.pieces) this.scene.add(p.object);
    this.anchorZ = goal.anchorZ ?? len + 42;
    this.bosses = sim.track.bosses.map((spec) => new BossView(kit, this._world, spec));
    for (const b of this.bosses) this.scene.add(b.object);
  }


  // ---------------- eventos visuais ----------------
  onEvent(e: SimEvent, sim: GameSim): void {
    const p = 'slot' in e ? sim.players[e.slot] : undefined;
    const at = (y = 1): THREE.Vector3 => this.tmpV.set(p ? toWorldX(p.x) : 0, (p?.y ?? 0) + y, sim.dist);
    const pc = this.particles, gl = this.glow, pu = this.pulses;
    switch (e.type) {
      case 'hit':
        this.shake = 0.7;
        gl.emit(at(0.9), '#ff7a59', { count: 22, speed: 5, up: 3, size: 0.4, life: 0.7 });
        gl.emit(at(1.5), '#ffe14d', { count: 7, speed: 2.5, up: 4, size: 0.5, life: 1.0, shape: 'star' });
        pu.ring(at(0.9), '#ff5d73', 3.2, 0.45); pu.flash(at(0.9), '#ff8a70', 2.6, 0.25);
        break;
      case 'splash':
        pc.emit(at(0.15), this.theme.fx.splash, { count: 22, speed: 3.2, up: 5, size: 0.3, life: 0.8, shape: 'dot' });
        pu.groundRing(at(0.05), this.theme.fx.splashRing, 3.4, 0.55);
        break;
      case 'coin':
        gl.emit(at(1), '#ffd84d', { count: 8, speed: 2.8, up: 2.5, size: 0.42, life: 0.7, shape: 'star' });
        gl.emit(at(1), '#fff2a8', { count: 6, speed: 1.6, up: 1.5, size: 0.3, life: 0.5 });
        pu.ring(at(1), '#ffd84d', 2.2, 0.4); pu.flash(at(1), '#fff2a8', 1.6, 0.22);
        break;
      case 'heart':
        gl.emit(at(1), '#ff6f9a', { count: 14, speed: 3, up: 3, size: 0.5, life: 0.9, shape: 'star' });
        pu.ring(at(1), '#ff4d7a', 3, 0.55); pu.flash(at(1), '#ff9ab8', 2.4, 0.3);
        break;
      case 'star':
        gl.emit(at(1), '#ffe14d', { count: 24, speed: 4.5, up: 4, size: 0.55, life: 1.0, shape: 'star' });
        gl.emit(at(1), '#ffffff', { count: 10, speed: 2.5, up: 2, size: 0.4, life: 0.6 });
        pu.ring(at(1), '#ffe14d', 4, 0.6); pu.ring(at(1), '#ffffff', 2.4, 0.4); pu.flash(at(1), '#fff08a', 3.2, 0.35);
        break;
      case 'land':
        pc.emit(at(0.08), '#e8e0c8', { count: 8, speed: 1.8, up: 0.8, size: 0.28, life: 0.5, gravity: 2, shape: 'dot' });
        pu.groundRing(at(0.05), '#ffffff', 1.9, 0.4);
        break;
      case 'jump':
        pc.emit(at(0.08), '#ffffff', { count: 6, speed: 1.5, up: 0.6, size: 0.24, life: 0.45, gravity: 2, shape: 'dot' });
        break;
      case 'down':
        gl.emit(at(1), '#b8b0d6', { count: 8, speed: 1.6, up: 2, size: 0.45, life: 1.0, shape: 'star' });
        break;
      case 'revive':
        gl.emit(at(1), '#9be564', { count: 26, speed: 3.2, up: 3, size: 0.45, life: 0.9, shape: 'star' });
        pu.ring(at(1), '#9be564', 3.4, 0.6); pu.flash(at(1), '#d4ffa8', 2.6, 0.3);
        break;
      case 'turbo':
        this.shake = 0.25;
        pu.flash(this.tmpV.set(0, 1.4, sim.dist + 1), this.theme.palette.turbo, 6, 0.4);
        break;
      case 'start':
        pc.confetti(this.tmpV.set(0, 0, sim.dist + 4), 70);
        break;
      case 'teamBonus':
        pc.confetti(this.tmpV.set(0, 0, sim.dist + 12), 120);
        pu.flash(this.tmpV.set(0, 2, sim.dist + 8), '#ffd84d', 7, 0.4);
        break;
      case 'bossFight': this.activeBoss(sim)?.onFight(this.bossFx); this.shake = 0.3; break;
      case 'bossHit':
        this.activeBoss(sim)?.onHit(this.bossFx); this.shake = Math.max(this.shake, 0.22);
        gl.emit(at(1.6), '#ffe14d', { count: 6, speed: 3, up: 3.5, size: 0.45, life: 0.8, shape: 'star' });
        break;
      case 'bossPlayerDone':
        gl.emit(at(1.6), '#9be564', { count: 14, speed: 3.5, up: 3.5, size: 0.5, life: 1.0, shape: 'star' });
        pu.ring(at(1), '#9be564', 3.2, 0.5);
        break;
      case 'bossDefeated': this.activeBoss(sim)?.onDefeated(this.bossFx, e.tired); this.shake = e.tired ? 0.15 : 0.5; break;
      case 'finish':
        pc.confetti(this.tmpV.set(0, 0, sim.dist + 8), 420);
        this.fwTimer = 0;
        break;
      default: break;
    }
  }


  /** Chefe do encontro em andamento (null se nao houver). */
  private activeBoss(sim: GameSim): BossView | undefined {
    const id = sim.boss?.spec.id;
    return id === undefined ? undefined : this.bosses.find((b) => b.id === id);
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------- quadro ----------------
  render(sim: GameSim, frames: readonly SlotFrame[], flipX: boolean, time: number, dt: number): void {
    this.ensureTrack(sim);
    const theme = this.theme, L = theme.light, P = theme.palette;
    const sky = this.sky as Sky, terrain = this.terrain as Terrain, scenery = this.scenery as Scenery, kit = this.kit as WorldKit;
    const dist = sim.dist;
    const prog = sim.progress;
    const dusk = theme.fixedDusk ?? smooth(0.12, 0.95, prog);
    const camZ = dist - 7.5;

    // ceu, neblina e luz: dia -> entardecer (ou noite fixa)
    sky.update(this.camera.position, dusk, time);
    this.skyExtras?.update?.(this.camera.position, dusk, time);
    (this.scene.fog as THREE.Fog).color.copy(sky.horizon);
    this.hemi.color.set(P.hemiSkyDay).lerp(this.cA.set(P.hemiSkyDusk), dusk);
    this.hemi.groundColor.set(P.hemiGroundDay).lerp(this.cB.set(P.hemiGroundDusk), dusk);
    this.hemi.intensity = L.hemiIntensityDay + (L.hemiIntensityDusk - L.hemiIntensityDay) * dusk;
    this.sun.color.set(P.sunDay).lerp(this.cA.set(P.sunDusk), dusk);
    this.sun.intensity = L.sunIntensityDay + (L.sunIntensityDusk - L.sunIntensityDay) * dusk;
    this.updateShadowLight(dist, dusk);
    this.cA.set('#ffffff').lerp(this.cB.set(L.foliageTintDusk), dusk * 0.7);
    for (const m of scenery.tintMats) m.color.copy(this.cA);

    // chao e estrada acompanham a camera; texturas rolam para simular o movimento
    terrain.update(camZ + 150);

    const base = Math.floor((dist - 30) / SCENERY_SP);
    if (base !== this.scnBase) { this.scnBase = base; scenery.layout(base); }
    scenery.update?.(time, dist);
    this.updateItems(sim, time, dt);
    for (const b of this.bosses) b.update(sim, time, dt, this.bossFx);
    this.updateDecor(kit, time, dist, dusk);

    // jogadores
    const running = sim.phase === 'running';
    this.puppets.forEach((pp, i) => {
      const p = sim.players[i];
      if (!p) return;
      const frame = frames[i];
      pp.apply(p, frame?.person ?? null, flipX, time + i * 0.7, running, p.joined, frame?.gesture.relHip ?? 0);
      pp.group.position.set(toWorldX(p.x), p.y, dist - i * 0.35);
    });
    this.dustT -= dt;
    if (running && this.dustT <= 0) {
      this.dustT = 0.09;
      for (let i = 0; i < 4; i++) {
        const p = sim.players[i];
        if (!p || !p.joined || p.away || p.y > 0.05) continue;
        this.tmpV2.set(toWorldX(p.x) + (Math.random() - 0.5) * 0.3, 0.08, dist - i * 0.35 - 0.2);
        this.particles.emit(this.tmpV2, theme.fx.dust, { count: 1, speed: 0.5, up: 0.5, size: 0.22, life: 0.45, gravity: 0.5, shape: 'dot' });
      }
    }

    // particulas ambientes do mundo (polen/vagalumes, poeira alienigena...)
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = theme.ambient.interval;
      theme.ambient.emit({ particles: this.particles, glow: this.glow, at: this.tmpV2 }, dist, dusk);
    }

    // fogos de artificio apos a chegada
    if (sim.phase === 'finished') {
      this.fwTimer -= dt;
      if (this.fwTimer <= 0 && sim.phaseTime < 7) {
        this.fwTimer = 0.28 + Math.random() * 0.25;
        this.tmpV2.set((Math.random() - 0.5) * 36, 16 + Math.random() * 16, this.anchorZ - 6 - Math.random() * 6);
        const cols = theme.fx.fireworks;
        const col = cols[Math.floor(Math.random() * cols.length)] as string;
        this.glow.emit(this.tmpV2, col, { count: 34, speed: 7, size: 0.6, life: 1.4, gravity: 3, sphere: true, shape: 'glow' });
        this.pulses.flash(this.tmpV2, col, 7, 0.35);
      }
    }
    this.finishBlend += ((sim.phase === 'finished' ? 1 : 0) - this.finishBlend) * Math.min(1, dt * 1.6);

    // camera
    const fb = this.finishBlend;
    const joined = sim.activePlayers.filter((p) => !p.away);
    const targetX = joined.length ? joined.reduce((a, p) => a + toWorldX(p.x), 0) / joined.length : 0;
    const prevCam = this.camX;
    this.camX += (targetX * 0.35 - this.camX) * Math.min(1, dt * 3);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake * 0.5;
    const bob = running ? Math.sin(time * 9) * 0.035 : 0;
    this.camera.position.set(this.camX * (1 - fb) + (Math.random() - 0.5) * sh, 3.4 + 2.2 * fb + bob + (Math.random() - 0.5) * sh, camZ - 2 * fb);
    this.camera.lookAt(this.camX * 0.4 * (1 - fb), 1.3 + 4.5 * fb, dist + 12 + 24 * fb);
    const lean = Math.max(-0.05, Math.min(0.05, -(this.camX - prevCam) * 2.2));
    this.camera.rotateZ(lean * (1 - fb));
    const targetFov = theme.camera.baseFov + (sim.turboT > 0 ? 12 : 0) - 4 * fb;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }

    this.speedLines.update(dt, sim.turboT > 0 && running ? 1 : 0, this.camera.position, sim.speed);

    const hpx = this.renderer.domElement.height;
    this.particles.setView(hpx, this.fov);
    this.glow.setView(hpx, this.fov);
    this.particles.update(dt);
    this.glow.update(dt);
    this.pulses.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Luz principal: direcao do tema (dia -> entardecer); frustum de sombra acompanha o jogador sem tremer (snap ao texel). */
  private updateShadowLight(dist: number, dusk: number): void {
    const a = this.theme.light.lightDirDay, b = this.theme.light.lightDirDusk;
    this.lightDir.set(a[0] + (b[0] - a[0]) * dusk, a[1] + (b[1] - a[1]) * dusk, a[2] + (b[2] - a[2]) * dusk).normalize();
    this.lightRight.set(0, 1, 0).cross(this.lightDir).normalize();
    this.lightUp.copy(this.lightDir).cross(this.lightRight).normalize();
    const texel = 44 / 2048;
    const c = this.tmpV.set(0, 0, dist + 10);
    const ra = Math.round(c.dot(this.lightRight) / texel) * texel;
    const rb = Math.round(c.dot(this.lightUp) / texel) * texel;
    const d = c.dot(this.lightDir);
    c.copy(this.lightRight).multiplyScalar(ra).addScaledVector(this.lightUp, rb).addScaledVector(this.lightDir, d);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(this.lightDir, 45);
    this.sun.target.updateMatrixWorld();
  }

  private updateItems(sim: GameSim, time: number, dt: number): void {
    const lo = sim.dist - VIEW_BEHIND;
    const hi = sim.dist + VIEW_AHEAD;
    const t = this.tmpO;
    let nb = 0;
    for (const it of this.items) {
      const { e, obj } = it;
      const visible = e.z > lo && e.z < hi && !(it.pickup && sim.isCollectedByAny(e.id));
      obj.visible = visible;
      if (!visible) continue;
      if (!it.pickup) continue;
      const ph = time * 3 + e.z;
      const bob = Math.sin(ph) * 0.1;
      obj.position.y = it.baseY + bob;
      const core = it.core as THREE.Object3D;
      core.rotation.y += dt * it.spin;
      let pulse = 1;
      if (e.kind === 'heart') pulse = 1 + 0.16 * Math.max(0, Math.sin(time * 6 + e.z)) ** 2;
      else if (e.kind === 'star') { pulse = 1 + 0.1 * Math.sin(time * 5 + e.z); core.rotation.z = Math.sin(time * 2 + e.z) * 0.25; } else pulse = 1 + 0.06 * Math.sin(time * 6 + e.z);
      core.scale.setScalar(pulse * (it.baseY > 0.7 ? 1.3 : 1));
      if (it.airRing) it.airRing.scale.setScalar(1 + 0.25 * Math.sin(time * 5 + e.z));
      const halo = it.halo as THREE.Sprite;
      const hs = (e.kind === 'coin' ? 1.5 : e.kind === 'heart' ? 1.9 : 2.3) * (1 + 0.14 * Math.sin(time * 4 + e.z * 1.3));
      halo.scale.set(hs, hs, 1);
      if (nb < MAX_BLOBS) {
        const h = obj.position.y;
        const s = (e.kind === 'coin' ? 0.8 : 1.1) * (1 - Math.min(0.5, h * 0.12));
        t.position.set(obj.position.x, 0.03, e.z); t.scale.set(s, 1, s * 0.8); t.rotation.set(0, 0, 0); t.updateMatrix();
        this.blobs.setMatrixAt(nb++, t.matrix);
      }
    }
    this.blobs.count = nb;
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  /** animacoes de decoracao: setas do turbo e pecas do tema (bandeiras, baloes, bandeirolas, janelas) */
  private updateDecor(kit: WorldKit, time: number, dist: number, dusk: number): void {
    for (let i = 0; i < 3; i++) (kit.chevMats[i] as THREE.MeshBasicMaterial).opacity = 0.25 + 0.75 * Math.max(0, Math.sin(time * 9 - i * 1.1));
    kit.padMat.opacity = 0.7 + 0.15 * Math.sin(time * 6);
    for (const p of this.pieces) p.update?.(time, dist, dusk);
  }

  dispose(): void { this.teardown(); this.renderer.dispose(); }
}
