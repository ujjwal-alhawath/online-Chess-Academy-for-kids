import { XpProgress, BadgeDTO } from './student.types';
import { AdaptiveRoleInsights } from './adaptive.types';

export type NormalizedActivityType =
  | 'LESSON_COMPLETED'
  | 'PUZZLE_SOLVED'
  | 'GAME_COMPLETED'
  | 'TOURNAMENT_JOINED'
  | 'TOURNAMENT_COMPLETED'
  | 'BADGE_EARNED';

export interface NormalizedActivityItem {
  id: string;
  studentId: string;
  studentName: string;
  type: NormalizedActivityType;
  title: string;
  summary: string;
  timestamp: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export type DerivedAssignmentStatus =
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'OVERDUE';

export interface ClassPerformanceSummary {
  id: string;
  name: string;
  gradeLevel: string;
  joinCode: string;
  isActive: boolean;
  studentCount: number;
  avgRating: number;
  avgXp: number;
  lessonsCompleted: number;
  puzzlesSolved: number;
  assignmentCount: number;
  assignmentCompletionRate: number;
}

export interface TeacherDashboardResponse {
  success: boolean;
  teacher: {
    id: string;
    displayName: string;
    title: string;
  };
  metrics: {
    totalClasses: number;
    activeClasses: number;
    totalStudents: number;
    activeStudents: number;
    totalAssignments: number;
    lessonsCompleted: number;
    puzzlesSolved: number;
    tournamentEntries: number;
    tournamentsJoined: number;
  };
  classPerformanceSummary: ClassPerformanceSummary[];
  recentAssignments: Array<{
    id: string;
    classId: string;
    title: string;
    contentType: 'LESSON' | 'PUZZLE';
    dueAt: string | null;
    publishedAt: string;
    status: 'ACTIVE' | 'ARCHIVED';
  }>;
  recentGames: Array<{
    id: string;
    gameMode: string;
    whitePlayerName: string;
    blackPlayerName: string;
    result: string;
    terminationReason: string | null;
    completedAt: string;
  }>;
  recentActivity: NormalizedActivityItem[];
  studentHighlights: Array<{
    id: string;
    displayName: string;
    avatar: string;
    rating: number;
    level: number;
    xp: number;
    streak: number;
    lessonsCompleted: number;
    puzzlesSolved: number;
    puzzleAccuracy: number;
  }>;
}

export interface TeacherClassSummary {
  id: string;
  name: string;
  description: string;
  gradeLevel: string;
  joinCode: string;
  isActive: boolean;
  studentCount: number;
  assignmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClassRosterStudent {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  rating: number;
  xp: number;
  level: number;
  currentStreak: number;
  lessonsCompleted: number;
  puzzlesSolved: number;
  puzzleAccuracy: number;
  gamesPlayed: number;
  winRate: number;
  lastActiveDate: string | null;
  joinedAt: string | null;
}

export interface TeacherAssignmentSummary {
  id: string;
  classId: string;
  className?: string;
  contentType: 'LESSON' | 'PUZZLE';
  title: string;
  description: string;
  dueAt: string | null;
  publishedAt: string;
  status: 'ACTIVE' | 'ARCHIVED';
  targetTitle?: string;
  targetMeta?: string;
  totalStudents: number;
  completedCount: number;
  inProgressCount?: number;
  overdueCount?: number;
  assignedCount?: number;
  completionRate: number;
  studentStatuses?: Array<{
    studentId: string;
    displayName: string;
    status: DerivedAssignmentStatus;
  }>;
}

export interface TeacherClassDetailResponse {
  success: boolean;
  class: {
    id: string;
    name: string;
    description: string;
    gradeLevel: string;
    joinCode: string;
    isActive: boolean;
    studentCount: number;
    avgRating: number;
    avgXp: number;
    createdAt: string;
  };
  roster: ClassRosterStudent[];
  assignments: TeacherAssignmentSummary[];
  recentActivity: NormalizedActivityItem[];
}

export interface SafeStudentDetailResponse {
  success: boolean;
  student: {
    id: string;
    username: string;
    displayName: string;
    avatar: string;
    rating: number;
    level: number;
    xp: number;
    xpProgress: XpProgress;
    streak: {
      current: number;
      longest: number;
      lastActiveDate: string | null;
    };
    stats: {
      gamesPlayed: number;
      gamesWon: number;
      gamesLost: number;
      gamesDrawn: number;
      winRate: number;
      puzzlesSolved: number;
      puzzleAttempts: number;
      puzzleAccuracy: number;
      lessonsCompleted: number;
      totalPublishedLessons: number;
      lessonProgressPercentage: number;
      tournamentsPlayed: number;
    };
  };
  learning: {
    completedCount: number;
    inProgressCount: number;
    totalPublished: number;
    completionPercentage: number;
    lessons: Array<{
      lessonId: string;
      title: string;
      category: string;
      difficulty: string;
      status: string;
      isCompleted: boolean;
      score: number;
      completedAt: string | null;
    }>;
  };
  puzzles: {
    solvedCount: number;
    totalAttempts: number;
    solvedAttempts: number;
    accuracy: number;
    recentAttempts: Array<{
      id: string;
      puzzleId: string;
      title: string;
      theme: string;
      difficulty: number;
      solved: boolean;
      mistakes: number;
      hintsUsed: number;
      score: number;
      createdAt: string;
    }>;
  };
  chess: {
    rating: number;
    gamesPlayed: number;
    gamesWon: number;
    gamesLost: number;
    gamesDrawn: number;
    winRate: number;
    recentGames: Array<{
      id: string;
      gameMode: string;
      playerColor: 'WHITE' | 'BLACK';
      opponentName: string;
      result: string;
      outcome: 'WIN' | 'LOSS' | 'DRAW';
      terminationReason: string | null;
      moveCount: number;
      completedAt: string;
    }>;
    tournaments: Array<{
      tournamentId: string;
      name: string;
      tournamentStatus: string;
      participantStatus: string;
      wins: number;
      losses: number;
      rank: number | null;
      joinedAt: string;
    }>;
  };
  badges: BadgeDTO[];
  recentActivity: NormalizedActivityItem[];
  enrolledClasses?: Array<{
    id: string;
    name: string;
    gradeLevel: string;
    isActive: boolean;
  }>;
  assignments?: Array<{
    id: string;
    classId: string;
    className: string;
    title: string;
    contentType: 'LESSON' | 'PUZZLE';
    dueAt: string | null;
    assignmentStatus: 'ACTIVE' | 'ARCHIVED';
    studentStatus: DerivedAssignmentStatus;
  }>;
  adaptive?: AdaptiveRoleInsights;
}

export interface CurriculumOptionsResponse {
  success: boolean;
  lessons: Array<{
    id: string;
    title: string;
    category: string;
    difficulty: string;
    order: number;
    xpReward: number;
  }>;
  puzzles: Array<{
    id: string;
    title: string;
    theme: string;
    difficulty: number;
    xpReward: number;
  }>;
}
