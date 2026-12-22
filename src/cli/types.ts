import type { ContributionsResponse } from '../github/types';
import type { UserProfileData } from '../profile/types';

export interface LocalActivityData {
  displayName: string;
  repoCount: number;
  activityByYear: Record<string, ContributionsResponse>;
}

export interface LocalDevGridPayload {
  mode: 'local-cli';
  generatedAt: string;
  repoCount: number;
  firstCommitDate: string | null;
  displayName: string;
  profile: UserProfileData;
  activityByYear: Record<string, ContributionsResponse>;
}
