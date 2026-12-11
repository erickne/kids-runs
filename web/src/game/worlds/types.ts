import type * as THREE from 'three';
import type { Entity, EntityKind } from '../../core/track';
import type { Particles } from '../effects';
import type { WorldKit } from './helpers';
import type { WorldId } from './ids';

// ---------------------------------------------------------------------------
// Contrato de um mundo tematico. A simulacao (src/core) NAO muda: cada mundo so
// decide a APARENCIA dos mesmos EntityKind, respeitando a pegada do colisor.
// Para criar um mundo: copie dayTheme (worlds/day.ts), troque o que quiser e registre em worlds/index.ts.
// ---------------------------------------------------------------------------

/** Cores '#rrggbb' do mundo. Dia -> entardecer sao interpolados pela cena (mundos noturnos usam fixedDusk). */
export interface WorldPalette {
  skyTopDay: string;
  skyHorizonDay: string;
  skyTopDusk: string;
  skyHorizonDusk: string;
  hemiSkyDay: string;
  hemiSkyDusk: string;
  hemiGroundDay: string;
  hemiGroundDusk: string;
  /** sol (ou lua / luz principal) */
  sunDay: string;
  sunDusk: string;
  grassA: string;
  grassB: string;
  roadAsphalt: string;
  shoulder: string;
  curbRed: string;
  curbWhite: string;
  turbo: string;
}

/** Pintores de canvas das texturas do chao (ground 256x512 = 10m x 32m, road 256x256 = 16m, curb 32x64 = 4m). */
export interface TerrainPainters {
  ground: (g: CanvasRenderingContext2D, p: WorldPalette) => void;
  road: (g: CanvasRenderingContext2D, p: WorldPalette) => void;
  curb: (g: CanvasRenderingContext2D, p: WorldPalette) => void;
  /** rugosidade dos materiais (padrao: ground 1, shoulder 1, road 0.92, curb 0.7) */
  roughness?: { ground?: number; shoulder?: number; road?: number; curb?: number };
}

/** Luz e neblina. `*Day` vale em progresso 0, `*Dusk` em progresso 1 (ou em fixedDusk). */
export interface WorldLight {
  hemiIntensityDay: number;
  hemiIntensityDusk: number;
  sunIntensityDay: number;
  sunIntensityDusk: number;
  /** multiplicador de cor da folhagem instanciada ao entardecer (tintMats do cenario) */
  foliageTintDusk: string;
  fogNear: number;
  fogFar: number;
  /** direcao da luz principal: [x, y, z] em dia e em entardecer (a luz aponta de la para o alvo) */
  lightDirDay: readonly [number, number, number];
  lightDirDusk: readonly [number, number, number];
}

/** Ceu: o dome tem gradiente + sol + estrelas; o resto e opcional por tema. */
export interface SkyConfig {
  clouds: boolean;
  /** cor com a qual as nuvens tingem ao entardecer */
  cloudDuskTint: string;
  rainbow: boolean;
  /** colinas e montanhas distantes (null = nao desenha) */
  hills: { colors: readonly string[]; duskTint: string } | null;
  mountains: { colors: readonly string[]; duskTint: string; snow: boolean } | null;
  /** visibilidade minima das estrelas (0 = so ao entardecer, 1 = sempre) */
  starsMin: number;
  /** teto da visibilidade das estrelas (padrao 1; 0 = nunca, ex.: masmorra) */
  starsMax?: number;
  /** desenha o brilho/disco do sol no dome (false em mundos noturnos: use skyExtras para a lua) */
  sunInSky: boolean;
}

/** Objeto extra do ceu (lua, planetas, aurora...). `update` roda todo quadro. */
export interface SkyExtras {
  object: THREE.Object3D;
  update?(cam: THREE.Vector3, dusk: number, time: number): void;
}

/** Cenario instanciado ao longo da pista. Reposicionado quando a camera cruza uma celula. */
export const SCENERY_SP = 6;              // espacamento das celulas (m)
export const SCENERY_N = Math.ceil((170 + 50) / SCENERY_SP);

export interface Scenery {
  /** adicionado a cena (InstancedMesh sem frustum culling) */
  object: THREE.Object3D;
  /** materiais multiplicados pela cor de entardecer (foliageTintDusk) */
  tintMats: THREE.MeshStandardMaterial[];
  /** `base` = indice da primeira celula (celula k cobre z = k * SCENERY_SP) */
  layout(base: number): void;
  /** animacao opcional por quadro */
  update?(time: number, dist: number): void;
}

/** Peca de decoracao da pista (largada, chegada, marcadores). */
export interface DecorPiece {
  /** a cena adiciona e, ao trocar de pista/mundo, remove e libera os recursos nao compartilhados */
  object: THREE.Object3D;
  /** animacao por quadro (bandeiras, baloes, luz das janelas...) */
  update?(time: number, dist: number, dusk: number): void;
  /** so goal: z de onde sobem os fogos de artificio apos a chegada (padrao len + 42) */
  anchorZ?: number;
}

export type ObstacleKind = 'rock' | 'log' | 'branch' | 'fence' | 'mud' | 'turbo';
export type PickupKind = 'coin' | 'heart' | 'star';

/** Pegada do colisor em metros. Origem do grupo: centro lateral, z da entidade, chao (y = 0). */
export interface Footprint {
  /** largura util (m) = (x1 - x0) * pista * 0.92 */
  w: number;
  depth: number;
  yMin: number;
  yMax: number;
}

/** Item coletavel: `core` gira em torno de Y e pulsa; o halo/feixe/anel de altura sao adicionados pela cena. */
export interface PickupBuild {
  core: THREE.Object3D;
  /** rad/s */
  spin: number;
  /** objetos fixos extras (nao giram) */
  extras?: THREE.Object3D[];
}

export interface Ambient {
  /** segundos entre chamadas de `emit` */
  interval: number;
  /** emite 0..n particulas ambientes (vagalumes, polen, poeira alienigena...). `at` e um vetor reutilizavel. */
  emit(fx: { particles: Particles; glow: Particles; at: THREE.Vector3 }, dist: number, dusk: number): void;
}

export interface WorldTheme {
  readonly id: WorldId;
  readonly palette: WorldPalette;
  /** mundo noturno: so informativo para HUD/audio e testes */
  readonly night: boolean;
  /** se definido, `dusk` fica fixo (0 = dia pleno, 1 = entardecer/noite) em vez de acompanhar o progresso */
  readonly fixedDusk?: number;
  readonly light: WorldLight;
  readonly sky: SkyConfig;
  readonly skyExtras?: (kit: WorldKit) => SkyExtras;
  readonly terrain: TerrainPainters;
  readonly buildScenery: (kit: WorldKit) => Scenery;
  readonly buildObstacle: (kind: ObstacleKind, e: Entity, kit: WorldKit, fp: Footprint) => THREE.Object3D;
  readonly buildPickup: (kind: PickupKind, e: Entity, kit: WorldKit, fp: Footprint) => PickupBuild;
  /** cores do halo/feixe de cada item e dos efeitos de coleta */
  readonly itemColors: Readonly<Record<PickupKind, { core: string; glow: string }>>;
  readonly buildStart: (kit: WorldKit) => DecorPiece;
  readonly buildGoal: (kit: WorldKit, trackLength: number) => DecorPiece;
  /** marcadores laterais (baloes a cada 100 m...) */
  readonly buildRoadside?: (kit: WorldKit, trackLength: number) => DecorPiece;
  readonly ambient: Ambient;
  /** cores de efeitos que dependem do mundo */
  readonly fx: {
    dust: string;
    splash: string;
    splashRing: string;
    fireworks: readonly string[];
  };
  readonly camera: { baseFov: number };
}

export const OBSTACLE_KINDS: readonly ObstacleKind[] = ['rock', 'log', 'branch', 'fence', 'mud', 'turbo'];
export const PICKUP_KINDS: readonly PickupKind[] = ['coin', 'heart', 'star'];
export const isPickupKind = (k: EntityKind): k is PickupKind => k === 'coin' || k === 'heart' || k === 'star';
