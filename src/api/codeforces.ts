import type { JsonStore } from '../cache/store';
import { apiGet } from './client';
import {
  mapRatingChange,
  mapSubmission,
  mapUserInfo,
  type RawProfileRating,
  type RawProfileSubmission,
  type RawUserInfo,
} from './profile';
import type {
  ProblemSummary,
  ProblemsetData,
  RatingChange,
  SubmissionSummary,
  UserInfo,
} from './types';
import { problemKey } from './types';

interface RawProblem {
  contestId: number;
  index: string;
  name: string;
  type?: string;
  rating?: number;
  tags?: string[];
}

interface RawStatistic {
  contestId: number;
  index: string;
  solvedCount: number;
}

interface ProblemsetResult {
  problems: RawProblem[];
  problemStatistics: RawStatistic[];
}

interface RawSubmission {
  verdict?: string;
  problem?: { contestId?: number; index?: string };
}

export interface ProblemsetLoad {
  data: ProblemsetData;
  stale: boolean;
  /** Se muestra al usuario cuando se usa la cache porque la red fallo. */
  warning?: string;
}

const PROBLEMSET_KEY = 'problemset-v1';
const SOLVED_TTL_MS = 30 * 60 * 1000;
const USER_TTL_MS = 10 * 60 * 1000;
const RATING_TTL_MS = 60 * 60 * 1000;
const SUBMISSIONS_TTL_MS = 10 * 60 * 1000;

function solvedKey(handle: string): string {
  return `solved-${handle.trim().toLowerCase()}`;
}

function userKey(handle: string): string {
  return `user-v2-${handle.trim().toLowerCase()}`;
}

function ratingKey(handle: string): string {
  return `rating-${handle.trim().toLowerCase()}`;
}

function submissionsKey(handle: string, count: number): string {
  return `submissions-${handle.trim().toLowerCase()}-${count}`;
}

/**
 * Cliente de la API publica de Codeforces con cache en disco.
 *
 * La lista completa de problemas (unos 11.000) se descarga una vez y se
 * filtra en memoria: es mas rapido que pedir paginas y permite busqueda y
 * filtros combinados sin mas peticiones.
 */
export class CodeforcesApi {
  constructor(
    private readonly store: JsonStore,
    private readonly log: (line: string) => void,
    private readonly cacheMs: () => number,
  ) {}

  async problemset(force = false): Promise<ProblemsetLoad> {
    const ttl = this.cacheMs();
    const cached = await this.store.read<ProblemsetData>(PROBLEMSET_KEY, force ? 0 : ttl);
    if (cached) {
      return { data: cached, stale: false };
    }

    const anyAge = await this.store.read<ProblemsetData>(PROBLEMSET_KEY);
    try {
      const result = await apiGet<ProblemsetResult>('problemset.problems');
      const solvedByProblem = new Map<string, number>();
      for (const stat of result.problemStatistics ?? []) {
        solvedByProblem.set(`${stat.contestId}${stat.index}`, stat.solvedCount);
      }

      const problems: ProblemSummary[] = (result.problems ?? [])
        .map((problem) => ({
          contestId: problem.contestId,
          index: problem.index,
          name: problem.name,
          rating: problem.rating,
          tags: problem.tags ?? [],
          solvedCount: solvedByProblem.get(`${problem.contestId}${problem.index}`),
        }))
        // Lo mas nuevo primero: es lo que suele interesar al abrir la lista.
        .sort((a, b) => b.contestId - a.contestId || a.index.localeCompare(b.index));

      const data: ProblemsetData = { problems, fetchedAt: Date.now() };
      await this.store.write(PROBLEMSET_KEY, data);
      this.log(`[api] ${problems.length} problemas descargados`);
      return { data, stale: false };
    } catch (error) {
      if (anyAge) {
        const message = error instanceof Error ? error.message : String(error);
        this.log(`[api] usando lista en cache: ${message}`);
        return {
          data: anyAge,
          stale: true,
          warning: `No se pudo actualizar la lista; se muestra la copia guardada. ${message}`,
        };
      }
      throw error;
    }
  }

  /** Devuelve el handle tal como lo escribe Codeforces (respetando mayusculas). */
  async userInfo(handle: string, force = false): Promise<UserInfo> {
    const cached = await this.store.read<UserInfo>(userKey(handle), force ? 0 : USER_TTL_MS);
    if (cached) {
      return cached;
    }

    const users = await apiGet<RawUserInfo[]>('user.info', { handles: handle });
    const first = users[0];
    if (!first) {
      throw new Error(`No encontre el handle "${handle}" en Codeforces.`);
    }
    const info = mapUserInfo(first);
    await this.store.write(userKey(handle), info);
    return info;
  }

  /** Historial de concursos puntuados, del mas antiguo al mas reciente. */
  async ratingHistory(handle: string, force = false): Promise<RatingChange[]> {
    const key = ratingKey(handle);
    const cached = await this.store.read<RatingChange[]>(key, force ? 0 : RATING_TTL_MS);
    if (cached) {
      return cached;
    }

    const result = await apiGet<RawProfileRating[]>('user.rating', { handle });
    const changes = result
      .map(mapRatingChange)
      .filter((change): change is RatingChange => change !== undefined)
      .sort((a, b) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds);
    await this.store.write(key, changes);
    this.log(`[api] ${changes.length} concursos de ${handle}`);
    return changes;
  }

  /** Ultimos envios publicos, del mas reciente al mas antiguo. */
  async recentSubmissions(
    handle: string,
    count = 20,
    force = false,
  ): Promise<SubmissionSummary[]> {
    const limit = Math.max(1, Math.min(100, Math.floor(count)));
    const key = submissionsKey(handle, limit);
    const cached = await this.store.read<SubmissionSummary[]>(
      key,
      force ? 0 : SUBMISSIONS_TTL_MS,
    );
    if (cached) {
      return cached;
    }

    const result = await apiGet<RawProfileSubmission[]>(
      'user.status',
      { handle, from: 1, count: limit },
      30000,
    );
    const submissions = result
      .map(mapSubmission)
      .filter((item): item is SubmissionSummary => item !== undefined)
      .sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds)
      .slice(0, limit);
    await this.store.write(key, submissions);
    this.log(`[api] ${submissions.length} envios recientes de ${handle}`);
    return submissions;
  }

  /** Conjunto de claves "1920A" con veredicto OK. */
  async solved(handle: string, force = false): Promise<Set<string>> {
    const key = solvedKey(handle);
    const cached = await this.store.read<string[]>(key, force ? 0 : SOLVED_TTL_MS);
    if (cached) {
      return new Set(cached);
    }

    const submissions = await apiGet<RawSubmission[]>(
      'user.status',
      { handle, from: 1, count: 100000 },
      30000,
    );
    const solved = new Set<string>();
    for (const submission of submissions) {
      if (submission.verdict !== 'OK' || !submission.problem?.contestId || !submission.problem.index) {
        continue;
      }
      solved.add(problemKey({ contestId: submission.problem.contestId, index: submission.problem.index }));
    }

    const list = [...solved];
    await this.store.write(key, list);
    this.log(`[api] ${list.length} problemas resueltos de ${handle}`);
    return solved;
  }

  async clearProblemCache(): Promise<void> {
    await this.store.remove(PROBLEMSET_KEY);
  }
}
