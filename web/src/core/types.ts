/** Ponto do esqueleto: x, y normalizados (0..1 da imagem) e confianca. */
export type Keypoint = readonly [number, number, number];

export interface Person {
  readonly id: number;
  readonly kp: readonly Keypoint[]; // COCO-17
  readonly box: readonly [number, number, number, number];
  /** Cor do torso (Lab 0..255), quando o servidor consegue medir. */
  readonly sig?: readonly [number, number, number];
}

export interface PosesMessage {
  readonly type: 'poses';
  readonly seq: number;
  readonly t: number;
  readonly infer_ms: number;
  readonly dropped: number;
  readonly w: number;
  readonly h: number;
  readonly people: readonly Person[];
}

export interface SettingsMessage {
  readonly type: 'settings';
  readonly flipX: boolean;
  readonly showSkeleton: boolean;
}

export interface ControlMessage {
  readonly type: 'control';
  readonly action: 'start' | 'restart' | 'lobby';
}

export interface StatsMessage {
  readonly type: 'stats';
  readonly fps: number | null;
  readonly rtt: number | null;
}

/** Fonte de poses ativa no servidor: celular (camera) ou webcam do notebook. */
export interface SourceMessage {
  readonly type: 'source';
  readonly source: string;
  readonly options: readonly string[];
}

export type ServerMessage = PosesMessage | SettingsMessage | ControlMessage | StatsMessage | SourceMessage | { type: 'error'; message: string };

/** Indices COCO-17. */
export const KP = {
  nose: 0, leftEye: 1, rightEye: 2, leftEar: 3, rightEar: 4,
  leftShoulder: 5, rightShoulder: 6, leftElbow: 7, rightElbow: 8,
  leftWrist: 9, rightWrist: 10, leftHip: 11, rightHip: 12,
  leftKnee: 13, rightKnee: 14, leftAnkle: 15, rightAnkle: 16,
} as const;

export const MAX_PLAYERS = 4;
