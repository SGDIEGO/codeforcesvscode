import { problemKey, type ProblemSummary } from '../api/types';
import { dailyBand, type DailyRange } from './daily';

/** Reto aleatorio pendiente e historial de elecciones. */
export const RANDOM_STATE_KEY = 'codeforces.random';
export const RANDOM_HISTORY_KEY = 'codeforces.random.history';

/** Cuantos problemas se recuerdan para no repetirlos al azar. */
export const RANDOM_HISTORY_LIMIT = 30;
export const RANDOM_RECENT_LIMIT = 12;

export interface RandomState {
  key: string;
  pickedAt: number;
}

export interface RandomHistoryEntry {
  key: string;
  pickedAt: number;
}

export interface RandomConfig {
  autoRating: boolean;
  minRating: number;
  maxRating: number;
}

export type RandomRange = DailyRange;

export function normalizeRandomConfig(
  value: Partial<RandomConfig> | undefined,
): RandomConfig {
  return {
    autoRating: value?.autoRating !== false,
    minRating: Number.isFinite(value?.minRating) ? Number(value?.minRating) : 800,
    maxRating: Number.isFinite(value?.maxRating) ? Number(value?.maxRating) : 1600,
  };
}

/** Mismo criterio que el reto diario: +-200 alrededor de tu rating. */
export function randomBand(
  userRating: number | undefined,
  config: RandomConfig,
): RandomRange {
  return dailyBand(userRating, config);
}

/**
 * Problemas elegibles: dentro del rango, sin resolver y fuera de las claves
 * excluidas (el reto diario y el historial reciente se pasan como excluidas).
 */
export function randomCandidates(
  problems: ProblemSummary[],
  range: RandomRange,
  solved?: Set<string>,
  excludeKeys: Iterable<string> = [],
): ProblemSummary[] {
  const excluded = new Set(excludeKeys);
  return problems
    .filter((problem) => {
      const key = problemKey(problem);
      if (excluded.has(key) || (solved?.has(key) ?? false)) {
        return false;
      }
      if (
        range.minRating !== undefined &&
        (problem.rating === undefined || problem.rating < range.minRating)
      ) {
        return false;
      }
      if (
        range.maxRating !== undefined &&
        (problem.rating === undefined || problem.rating > range.maxRating)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.contestId - b.contestId || a.index.localeCompare(b.index));
}

/**
 * Elige uno al azar evitando los ultimos vistos. Si todos los candidatos son
 * recientes, se permite repetir para que el reto nunca falte.
 */
export function pickRandom(
  candidates: ProblemSummary[],
  recentKeys: Iterable<string> = [],
  random: () => number = Math.random,
): ProblemSummary | undefined {
  if (candidates.length === 0) {
    return undefined;
  }
  const recent = new Set(recentKeys);
  const fresh = candidates.filter((problem) => !recent.has(problemKey(problem)));
  const pool = fresh.length > 0 ? fresh : candidates;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index];
}

/** Historial compacto: la clave elegida se mueve al final y no se duplica. */
export function recordRandomPick(
  history: RandomHistoryEntry[],
  key: string,
  pickedAt = Date.now(),
  limit = RANDOM_HISTORY_LIMIT,
): RandomHistoryEntry[] {
  const next = history.filter((entry) => entry.key !== key);
  next.push({ key, pickedAt });
  next.sort((a, b) => a.pickedAt - b.pickedAt);
  return next.slice(-Math.max(1, limit));
}

export function recentRandomKeys(
  history: RandomHistoryEntry[],
  limit = RANDOM_RECENT_LIMIT,
): string[] {
  return [...history]
    .sort((a, b) => a.pickedAt - b.pickedAt)
    .slice(-Math.max(0, limit))
    .map((entry) => entry.key);
}

/** Un reto sigue pendiente mientras no aparezca en los problemas resueltos. */
export function shouldKeepPending(
  state: RandomState | undefined,
  solved: Set<string> | undefined,
): boolean {
  return state !== undefined && !(solved?.has(state.key) ?? false);
}
