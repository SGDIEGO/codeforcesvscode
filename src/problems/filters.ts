import type * as vscode from 'vscode';
import type { FilterState, ProblemSummary, SolvedFilter } from '../api/types';
import { problemKey } from '../api/types';

const STORAGE_KEY = 'codeforces.problemFilters';

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function normalizeFilters(value: unknown): FilterState {
  if (!value || typeof value !== 'object') {
    return {};
  }
  const record = value as Record<string, unknown>;
  const filters: FilterState = {};

  if (typeof record.search === 'string' && record.search.trim()) {
    filters.search = record.search.trim();
  }
  const min = positiveNumber(record.minRating);
  const max = positiveNumber(record.maxRating);
  if (min !== undefined) {
    filters.minRating = min;
  }
  if (max !== undefined) {
    filters.maxRating = max;
  }
  if (Array.isArray(record.tags)) {
    const tags = [...new Set(record.tags.filter((tag): tag is string => typeof tag === 'string'))];
    if (tags.length) {
      filters.tags = tags;
    }
  }
  if (record.status === 'solved' || record.status === 'unsolved') {
    filters.status = record.status;
  }

  return filters;
}

export function loadFilters(context: vscode.ExtensionContext): FilterState {
  return normalizeFilters(context.workspaceState.get(STORAGE_KEY));
}

export async function saveFilters(
  context: vscode.ExtensionContext,
  filters: FilterState,
): Promise<void> {
  await context.workspaceState.update(STORAGE_KEY, normalizeFilters(filters));
}

export function hasFilters(filters: FilterState): boolean {
  return Boolean(
    filters.search ||
      filters.minRating !== undefined ||
      filters.maxRating !== undefined ||
      filters.tags?.length ||
      filters.status,
  );
}

export function sameFilters(a: FilterState, b: FilterState): boolean {
  const tagsA = a.tags ?? [];
  const tagsB = b.tags ?? [];
  return (
    (a.search ?? '') === (b.search ?? '') &&
    a.minRating === b.minRating &&
    a.maxRating === b.maxRating &&
    (a.status ?? 'all') === (b.status ?? 'all') &&
    tagsA.length === tagsB.length &&
    tagsA.every((tag) => tagsB.includes(tag))
  );
}

function matchesSearch(problem: ProblemSummary, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) {
    return true;
  }
  const key = problemKey(problem).toLowerCase();
  const haystack = `${key} ${problem.contestId} ${problem.index} ${problem.name}`.toLowerCase();
  return haystack.includes(query);
}

function matchesStatus(
  problem: ProblemSummary,
  status: SolvedFilter | undefined,
  solved: Set<string> | undefined,
): boolean {
  if (!status || status === 'all') {
    return true;
  }
  const isSolved = solved?.has(problemKey(problem)) ?? false;
  return status === 'solved' ? isSolved : !isSolved;
}

/**
 * Filtra la lista completa en memoria. Los tags se combinan con AND, igual que
 * el problemset de Codeforces. Si se filtra por rating, los problemas sin
 * rating quedan fuera: no se puede afirmar que esten en el rango.
 */
export function filterProblems(
  problems: ProblemSummary[],
  filters: FilterState,
  solved?: Set<string>,
): ProblemSummary[] {
  const tags = (filters.tags ?? []).map((tag) => tag.toLowerCase());

  return problems.filter((problem) => {
    if (filters.search && !matchesSearch(problem, filters.search)) {
      return false;
    }
    if (filters.minRating !== undefined || filters.maxRating !== undefined) {
      if (problem.rating === undefined) {
        return false;
      }
      if (filters.minRating !== undefined && problem.rating < filters.minRating) {
        return false;
      }
      if (filters.maxRating !== undefined && problem.rating > filters.maxRating) {
        return false;
      }
    }
    if (tags.length) {
      const problemTags = problem.tags.map((tag) => tag.toLowerCase());
      if (!tags.every((tag) => problemTags.includes(tag))) {
        return false;
      }
    }
    return matchesStatus(problem, filters.status, solved);
  });
}

export interface TagCount {
  tag: string;
  count: number;
}

export function tagCatalog(problems: ProblemSummary[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const problem of problems) {
    for (const tag of problem.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

function ratingLabel(min?: number, max?: number): string | undefined {
  if (min === undefined && max === undefined) {
    return undefined;
  }
  if (min !== undefined && max !== undefined) {
    return `${min}–${max}`;
  }
  return min !== undefined ? `≥ ${min}` : `≤ ${max}`;
}

export function describeFilters(filters: FilterState): string {
  const parts: string[] = [];
  const rating = ratingLabel(filters.minRating, filters.maxRating);
  if (rating) {
    parts.push(`Rating ${rating}`);
  }
  if (filters.tags?.length) {
    parts.push(filters.tags.length === 1 ? '1 tema' : `${filters.tags.length} temas`);
  }
  if (filters.status === 'solved') {
    parts.push('Resueltos');
  } else if (filters.status === 'unsolved') {
    parts.push('No resueltos');
  }
  if (filters.search) {
    parts.push(`"${filters.search}"`);
  }
  return parts.length ? parts.join(' · ') : 'Sin filtros';
}

export function ratingColor(rating?: number): string | undefined {
  if (rating === undefined) {
    return undefined;
  }
  if (rating < 1200) {
    return 'charts.foreground';
  }
  if (rating < 1400) {
    return 'charts.green';
  }
  if (rating < 1600) {
    return 'charts.blue';
  }
  if (rating < 1900) {
    return 'charts.purple';
  }
  if (rating < 2100) {
    return 'charts.orange';
  }
  if (rating < 2400) {
    return 'charts.red';
  }
  return 'charts.red';
}
