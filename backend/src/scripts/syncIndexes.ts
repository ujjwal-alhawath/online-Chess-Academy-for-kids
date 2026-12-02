import { connectDatabase, disconnectDatabase } from '../config/database';
import {
  Badge,
  ClassMembership,
  DailyChallenge,
  EmotionReflection,
  Game,
  Lesson,
  MasteryEvidence,
  ModelPredictionLog,
  ParentProfile,
  Puzzle,
  PuzzleAttempt,
  StudentBadge,
  StudentEngagementState,
  StudentLessonProgress,
  StudentProfile,
  StudentSkillMastery,
  TeacherAssignment,
  TeacherClass,
  TeacherProfile,
  Tournament,
  TournamentMatch,
  TournamentParticipant,
  User,
  XpTransaction,
} from '../models';
import { GamificationService } from '../services/gamification.service';

export const REGISTERED_PRODUCTION_MODELS = [
  User,
  StudentProfile,
  TeacherProfile,
  ParentProfile,
  Lesson,
  StudentLessonProgress,
  Puzzle,
  PuzzleAttempt,
  Game,
  Tournament,
  TournamentParticipant,
  TournamentMatch,
  Badge,
  StudentBadge,
  DailyChallenge,
  EmotionReflection,
  TeacherClass,
  ClassMembership,
  TeacherAssignment,
  StudentSkillMastery,
  MasteryEvidence,
  StudentEngagementState,
  ModelPredictionLog,
  XpTransaction,
];

export async function syncAllProductionIndexes(): Promise<Array<{ model: string; indexes: number }>> {
  const results: Array<{ model: string; indexes: number }> = [];
  for (const modelRef of REGISTERED_PRODUCTION_MODELS) {
    await modelRef.syncIndexes();
    const list = await modelRef.collection.indexes();
    results.push({ model: modelRef.modelName, indexes: list.length });
  }
  return results;
}

export async function ensureBaselineCatalog(): Promise<{ badgesSynced: number }> {
  const badgesData = [
    {
      badgeCode: 'FIRST_PUZZLE',
      name: 'First Puzzle Solved',
      description: 'Awarded for solving your very first tactical chess puzzle!',
      icon: '🌟',
      category: 'PUZZLES' as const,
    },
    {
      badgeCode: 'FIRST_GAME',
      name: 'First Chess Match',
      description: 'Awarded for completing your first full chess match!',
      icon: '♟️',
      category: 'GAMES' as const,
    },
    {
      badgeCode: 'STREAK_7',
      name: '7-Day Learning Streak',
      description: 'Awarded for practicing tactics 7 days in a row!',
      icon: '🔥',
      category: 'STREAKS' as const,
    },
    {
      badgeCode: 'PATTERN_MASTER',
      name: 'Pattern Master',
      description: 'Awarded for identifying 20 tactical patterns correctly!',
      icon: '🧠',
      category: 'PUZZLES' as const,
    },
    {
      badgeCode: 'TOURNAMENT_PLAYER',
      name: 'Tournament Competitor',
      description: 'Awarded for displaying great sportsmanship in an academy tournament!',
      icon: '🏆',
      category: 'SPORTSMANSHIP' as const,
    },
  ];

  for (const b of badgesData) {
    await Badge.findOneAndUpdate({ badgeCode: b.badgeCode }, { $set: b }, { upsert: true, new: true });
  }
  await GamificationService.getTodayChallenge();
  return { badgesSynced: badgesData.length };
}

async function main() {
  console.log('\n=== CHESS HERO: PRODUCTION INDEX SYNC & CATALOG INITIALIZATION ===\n');
  try {
    await connectDatabase();
    const indexReport = await syncAllProductionIndexes();
    const catalog = await ensureBaselineCatalog();

    console.log(`[Indexes] Synced ${indexReport.length} production models safely.`);
    console.log(`[Catalog] Verified ${catalog.badgesSynced} core badges & today's challenge.`);
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[Index Sync Fatal]', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
