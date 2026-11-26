import { NormalizedActivityItem, SafeStudentDetailResponse } from './teacher.types';

export interface ParentChildSummary {
  id: string;
  displayName: string;
  avatar: string;
  rating: number;
  xp: number;
  level: number;
  streak: {
    current: number;
    longest: number;
    lastActiveDate: string | null;
  };
  lessonsCompleted: number;
  puzzlesSolved: number;
  puzzleAccuracy: number;
  gamesPlayed: number;
  gamesWon: number;
  winRate: number;
  tournamentsPlayed: number;
}

export interface ParentDashboardResponse {
  success: boolean;
  parent: {
    id: string;
    displayName: string;
    notificationPreferences: {
      weeklyReport: boolean;
      achievementAlerts: boolean;
    };
  };
  children: ParentChildSummary[];
  primaryChildDetail: Omit<SafeStudentDetailResponse, 'success'> | null;
  recentActivity: NormalizedActivityItem[];
}
