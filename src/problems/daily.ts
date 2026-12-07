import { problemKey, type ProblemSummary } from '../api/types';

/** Estado persistido del reto de hoy. */
export const DAILY_STATE_KEY = 'codeforces.daily';
export const DAILY_HISTORY_KEY = 'codeforces.daily.history';

/** Cuantos dias se guardan para no repetir el mismo problema. */
export const DAILY_HISTORY_LIMIT = 30;
export const DAILY_RECENT_DAYS = 14;

export interface DailyState {
  date: string;
  key: string;
}

export interface DailyHistoryEntry {
  date: string;
  key: string;
}

export interface DailyConfig {
  autoRating: boolean;
  minRating: number;
  maxRating: number;
}

export interface DailyRange {
  minRating?: number;
  maxRating?: number;
}

/** Fecha local en formato `YYYY-MM-DD`: el reto cambia a medianoche local. */
export function dailyDateKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * FNV-1a de 32 bits. Es pequeno, estable entre plataformas y suficiente para
 * repartir las fechas por la lista de problemas.
 */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Rango de rating del reto. Con `autoRating` y un rating conocido se usa una
 * banda de +-200 redondeada a centenas; si no, el rango fijo configurado.
 * Un limite a 0 significa "sin limite".
 */
export function dailyBand(userRating: number | undefined, config: DailyConfig): DailyRange {
  if (
    config.autoRating &&
    userRating !== undefined &&
    Number.isFinite(userRating) &&
    userRating > 0
  ) {
    return {
      minRating: Math.max(800, Math.floor((userRating - 200) / 100) * 100),
      maxRating: Math.ceil((userRating + 200) / 100) * 100,
    };
  }

  const minRaw = Number(config.minRating);
  const maxRaw = Number(config.maxRating);
  let min = Number.isFinite(minRaw) && minRaw > 0 ? Math.round(minRaw) : undefined;
  let max = Number.isFinite(maxRaw) && maxRaw > 0 ? Math.round(maxRaw) : undefined;
  if (min !== undefined && max !== undefined && min > max) {
    [min, max] = [max, min];
  }
  return { minRating: min, maxRating: max };
}

/**
 * Candidatos ordenados de forma estable por contest e indice. Los problemas
 * sin rating quedan fuera si hay cualquier limite de rating.
 */
export function dailyCandidates(
  problems: ProblemSummary[],
  range: DailyRange,
  solved?: Set<string>,
): ProblemSummary[] {
  return problems
    .filter((problem) => {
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
      return !(solved?.has(problemKey(problem)) ?? false);
    })
    .sort((a, b) => a.contestId - b.contestId || a.index.localeCompare(b.index));
}

/**
 * Elige el problema del dia con la fecha como semilla. Si todos los candidatos
 * estan resueltos, se permite repetir uno para que el reto nunca falte.
 */
export function selectDaily(
  problems: ProblemSummary[],
  date: string,
  range: DailyRange,
  solved?: Set<string>,
  recentKeys: string[] = [],
): ProblemSummary | undefined {
  let candidates = dailyCandidates(problems, range, solved);
  if (candidates.length === 0 && solved && solved.size > 0) {
    candidates = dailyCandidates(problems, range);
  }
  if (candidates.length === 0) {
    return undefined;
  }

  const recent = new Set(recentKeys);
  const base = hashString(date) % candidates.length;
  for (let offset = 0; offset < candidates.length; offset++) {
    const candidate = candidates[(base + offset) % candidates.length];
    if (!recent.has(problemKey(candidate))) {
      return candidate;
    }
  }
  return candidates[base];
}

/** Claves de los ultimos dias, para no repetir el reto recientemente. */
export function recentDailyKeys(
  history: DailyHistoryEntry[],
  today: string,
  limit = DAILY_RECENT_DAYS,
): string[] {
  return history
    .filter((entry) => entry.date < today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-Math.max(0, limit))
    .map((entry) => entry.key);
}

/** Historial compacto y ordenado; el dia actual se reemplaza si se recalcula. */
export function recordDailyPick(
  history: DailyHistoryEntry[],
  date: string,
  key: string,
  limit = DAILY_HISTORY_LIMIT,
): DailyHistoryEntry[] {
  const next = history.filter((entry) => entry.date !== date);
  next.push({ date, key });
  next.sort((a, b) => a.date.localeCompare(b.date));
  return next.slice(-Math.max(1, limit));
}

export function normalizeDailyConfig(value: Partial<DailyConfig> | undefined): DailyConfig {
  return {
    autoRating: value?.autoRating !== false,
    minRating: Number.isFinite(value?.minRating) ? Number(value?.minRating) : 800,
    maxRating: Number.isFinite(value?.maxRating) ? Number(value?.maxRating) : 1600,
  };
}
