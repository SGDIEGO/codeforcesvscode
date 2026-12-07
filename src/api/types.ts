/** Modelo comun de problemas de Codeforces. */

export interface ProblemSummary {
  contestId: number;
  /** Letra o letra+numero: "A", "B1", "F2". */
  index: string;
  name: string;
  rating?: number;
  tags: string[];
  solvedCount?: number;
}

export interface Sample {
  input: string;
  output: string;
}

export interface ProblemStatement {
  html: string;
  samples: Sample[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
  inputFile?: string;
  outputFile?: string;
  /** Momento en que se descargo de Codeforces. */
  fetchedAt: number;
}

export interface UserInfo {
  handle: string;
  rating?: number;
  rank?: string;
  maxRating?: number;
  maxRank?: string;
  contribution?: number;
  friendOfCount?: number;
  country?: string;
  city?: string;
  organization?: string;
  firstName?: string;
  lastName?: string;
  avatar?: string;
  titlePhoto?: string;
  registrationTimeSeconds?: number;
  lastOnlineTimeSeconds?: number;
}

/** Un cambio de rating tras un concurso. */
export interface RatingChange {
  contestId: number;
  contestName: string;
  handle: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

/** Envio publico resumido para la vista de perfil. */
export interface SubmissionSummary {
  id: number;
  creationTimeSeconds: number;
  verdict?: string;
  programmingLanguage: string;
  timeConsumedMillis: number;
  memoryConsumedBytes: number;
  problem: {
    contestId: number;
    index: string;
    name: string;
    rating?: number;
  };
}

export type SolvedFilter = 'all' | 'solved' | 'unsolved';

export interface FilterState {
  search?: string;
  minRating?: number;
  maxRating?: number;
  tags?: string[];
  status?: SolvedFilter;
}

export interface ProblemsPage {
  problems: ProblemSummary[];
  total: number;
}

export interface ProblemsetData {
  problems: ProblemSummary[];
  fetchedAt: number;
}

/** Identificador corto y estable: "1920A". */
export function problemKey(problem: { contestId: number; index: string }): string {
  return `${problem.contestId}${problem.index}`;
}

/** Las gimnasios usan /gym/ y sus IDs son grandes. */
export function isGym(contestId: number): boolean {
  return contestId >= 100000;
}

export function problemUrl(problem: { contestId: number; index: string }): string {
  return isGym(problem.contestId)
    ? `https://codeforces.com/gym/${problem.contestId}/problem/${problem.index}`
    : `https://codeforces.com/problemset/problem/${problem.contestId}/${problem.index}`;
}

export function submitUrl(problem: { contestId: number; index: string }): string {
  return isGym(problem.contestId)
    ? `https://codeforces.com/gym/${problem.contestId}/submit/${problem.index}`
    : `https://codeforces.com/contest/${problem.contestId}/submit/${problem.index}`;
}

/** La API devuelve "OK" o "FAILED" con un comentario. */
export interface CodeforcesResponse<T> {
  status: 'OK' | 'FAILED';
  result?: T;
  comment?: string;
}
