import type { RatingChange, SubmissionSummary, UserInfo } from './types';

/** Respuesta cruda de `user.info`. */
export interface RawUserInfo {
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

/** Respuesta cruda de `user.rating`. */
export interface RawProfileRating {
  contestId: number;
  contestName: string;
  handle: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

/** Respuesta cruda de `user.status`. */
export interface RawProfileSubmission {
  id: number;
  creationTimeSeconds: number;
  verdict?: string;
  programmingLanguage?: string;
  timeConsumedMillis?: number;
  memoryConsumedBytes?: number;
  problem?: {
    contestId?: number;
    index?: string;
    name?: string;
    rating?: number;
  };
}

/** Normaliza `user.info` y conserva solo los campos publicos utiles. */
export function mapUserInfo(raw: RawUserInfo): UserInfo {
  return {
    handle: raw.handle,
    rating: raw.rating,
    rank: raw.rank,
    maxRating: raw.maxRating,
    maxRank: raw.maxRank,
    contribution: raw.contribution,
    friendOfCount: raw.friendOfCount,
    country: raw.country,
    city: raw.city,
    organization: raw.organization,
    firstName: raw.firstName,
    lastName: raw.lastName,
    avatar: raw.avatar,
    titlePhoto: raw.titlePhoto,
    registrationTimeSeconds: raw.registrationTimeSeconds,
    lastOnlineTimeSeconds: raw.lastOnlineTimeSeconds,
  };
}

export function mapRatingChange(raw: RawProfileRating): RatingChange | undefined {
  if (
    !Number.isFinite(raw.contestId) ||
    !Number.isFinite(raw.ratingUpdateTimeSeconds) ||
    typeof raw.contestName !== 'string'
  ) {
    return undefined;
  }
  return {
    contestId: raw.contestId,
    contestName: raw.contestName,
    handle: raw.handle,
    rank: raw.rank,
    ratingUpdateTimeSeconds: raw.ratingUpdateTimeSeconds,
    oldRating: raw.oldRating,
    newRating: raw.newRating,
  };
}

export function mapSubmission(raw: RawProfileSubmission): SubmissionSummary | undefined {
  const problem = raw.problem;
  if (
    problem?.contestId === undefined ||
    !problem.index ||
    !problem.name ||
    !Number.isFinite(raw.id)
  ) {
    return undefined;
  }
  return {
    id: raw.id,
    creationTimeSeconds: raw.creationTimeSeconds,
    verdict: raw.verdict,
    programmingLanguage: raw.programmingLanguage ?? '',
    timeConsumedMillis: raw.timeConsumedMillis ?? 0,
    memoryConsumedBytes: raw.memoryConsumedBytes ?? 0,
    problem: {
      contestId: problem.contestId,
      index: problem.index,
      name: problem.name,
      rating: problem.rating,
    },
  };
}
