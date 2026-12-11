import { alienTheme } from './alien';
import { dayTheme } from './day';
import { dungeonTheme } from './dungeon';
import { forestTheme } from './forest';
import type { WorldId } from './ids';
import type { WorldTheme } from './types';

const THEMES: Readonly<Record<WorldId, WorldTheme>> = {
  day: dayTheme,
  forest: forestTheme,
  alien: alienTheme,
  dungeon: dungeonTheme,
};

/** Tema (aparencia) de um mundo. Para um mundo novo: crie worlds/<id>.ts e registre aqui. */
export function getTheme(id: WorldId): WorldTheme { return THEMES[id]; }

export type { WorldTheme } from './types';
export { WorldKit } from './helpers';
