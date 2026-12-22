export interface ContributionDay {
  date: string; // YYYY-MM-DD
  count: number;
  level: number; // 0..4
}

export interface ContributionsResponse {
  contributions: ContributionDay[];
  total: number;
}

export interface LocalActivityData {
  displayName: string;
  repoCount: number;
  yearFilter?: number;
  activityByYear: Record<string, ContributionsResponse>;
}

export interface UserProfile {
  login: string;
  name: string | null;
  avatar_url: string;
  public_repos: number;
  created_at: string;
}

export type DataSource = 'primary' | 'fallback';

export type RegularityGrade = 'S' | 'A' | 'B' | 'C' | 'D';

export interface RegularityResult {
  score: number; // 0..100
  grade: RegularityGrade;
  label: string;
  activeDays: number;
  totalElapsedDays: number;
  activeDaysPct: number;
  activeWeeks: number;
  totalWeeks: number;
  weeklyConsistencyPct: number;
  isFallbackWindow: boolean;
}

export interface StreakStats {
  maxStreak: number;
  currentStreak: number;
  showCurrentStreak: boolean;
}

export interface WeekdayStat {
  dayIndex: number; // 0=Dom..6=Sáb
  name: string;
  count: number;
  share: number; // 0..1 relative to max weekday
}

export interface BusiestDay {
  date: string;
  count: number;
}

export interface GitHubStats {
  total: number;
  avgPerActiveDay: number;
  streaks: StreakStats;
  regularity: RegularityResult;
  busiestDay: BusiestDay | null;
  weekdays: WeekdayStat[];
  weekendSharePct: number;
}

export interface GitHubState {
  username: string;
  year: string;
  source: DataSource;
  contributions: ContributionDay[];
  total: number;
}
