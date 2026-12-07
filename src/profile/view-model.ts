import type { RatingChange, SubmissionSummary, UserInfo } from '../api/types';
import {
  formatDate,
  formatDuration,
  formatMemory,
  rankColor,
  ratingSeries,
  timeAgo,
  verdictText,
  verdictTone,
  type ChartPoint,
  type VerdictTone,
} from './format';

export interface SubmissionViewModel {
  key: string;
  name: string;
  verdict: string;
  tone: VerdictTone;
  language: string;
  when: string;
  duration: string;
  memory: string;
  contestId: number;
  index: string;
  rating?: number;
}

export interface ProfileViewModel {
  handle: string;
  name?: string;
  place?: string;
  avatar?: string;
  memberSince: string;
  lastOnline: string;
  rating?: number;
  rank?: string;
  maxRating?: number;
  maxRank?: string;
  contribution?: number;
  friends?: number;
  solved?: number;
  contests: number;
  ratingColor: string;
  chart: {
    points: ChartPoint[];
    min?: number;
    max?: number;
    last?: number;
    delta?: number;
  };
  submissions: SubmissionViewModel[];
  updated: string;
}

export function buildProfileViewModel(
  info: UserInfo,
  rating: RatingChange[],
  submissions: SubmissionSummary[],
  solvedCount: number | undefined,
  now = Date.now(),
): ProfileViewModel {
  const name = [info.firstName, info.lastName].filter(Boolean).join(' ');
  const place = [info.country, info.organization].filter(Boolean).join(' · ');
  const series = ratingSeries(rating);
  const submissionsView = submissions.map((submission) => ({
    key: `${submission.problem.contestId}${submission.problem.index}`,
    name: submission.problem.name,
    verdict: verdictText(submission.verdict),
    tone: verdictTone(submission.verdict),
    language: submission.programmingLanguage || '—',
    when: timeAgo(submission.creationTimeSeconds, now),
    duration: formatDuration(submission.timeConsumedMillis),
    memory: formatMemory(submission.memoryConsumedBytes),
    contestId: submission.problem.contestId,
    index: submission.problem.index,
    rating: submission.problem.rating,
  }));

  return {
    handle: info.handle,
    name: name || undefined,
    place: place || undefined,
    avatar: info.avatar,
    memberSince: formatDate(info.registrationTimeSeconds),
    lastOnline: timeAgo(info.lastOnlineTimeSeconds, now),
    rating: info.rating,
    rank: info.rank,
    maxRating: info.maxRating,
    maxRank: info.maxRank,
    contribution: info.contribution,
    friends: info.friendOfCount,
    solved: solvedCount,
    contests: rating.length,
    ratingColor: rankColor(info.rating),
    chart: {
      points: series.points,
      min: series.min,
      max: series.max,
      last: series.last,
      delta: series.delta,
    },
    submissions: submissionsView,
    updated: timeAgo(Math.floor(now / 1000), now),
  };
}
