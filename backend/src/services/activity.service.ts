import { Types } from 'mongoose';
import {
  Badge,
  Game,
  IGame,
  IStudentProfile,
  Lesson,
  PuzzleAttempt,
  StudentBadge,
  StudentLessonProgress,
  StudentProfile,
  TournamentParticipant,
  User,
} from '../models';
import { AppError } from '../middleware/errorHandler';
import { GamificationService } from './gamification.service';

export function createHttpError(statusCode: number, message: string): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  return error;
}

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

export interface StudentFeedRef {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  displayName: string;
}

export interface PuzzleAttemptAggregate {
  solvedAny: boolean;
  attemptCount: number;
}

export interface LessonProgressRecord {
  status: string;
  isCompleted: boolean;
  currentStep?: number;
}

/**
 * Derive student completion status for a teacher assignment solely from
 * persisted lesson progress and puzzle attempt records.
 */
export function deriveAssignmentStatus(
  assignment: {
    contentType: 'LESSON' | 'PUZZLE';
    lessonId?: Types.ObjectId | string | null;
    puzzleId?: Types.ObjectId | string | null;
    dueAt?: Date | null;
  },
  studentId: string,
  lessonProgressMap: Map<string, LessonProgressRecord>,
  puzzleAttemptMap: Map<string, PuzzleAttemptAggregate>,
  now: Date = new Date()
): DerivedAssignmentStatus {
  const isOverdue = Boolean(assignment.dueAt && new Date(assignment.dueAt).getTime() < now.getTime());

  if (assignment.contentType === 'LESSON' && assignment.lessonId) {
    const lessonIdStr =
      typeof assignment.lessonId === 'string'
        ? assignment.lessonId
        : assignment.lessonId.toString();
    const record = lessonProgressMap.get(`${studentId}:${lessonIdStr}`);

    if (record && (record.isCompleted || record.status === 'COMPLETED')) {
      return 'COMPLETED';
    }
    if (isOverdue) {
      return 'OVERDUE';
    }
    if (record && (record.status === 'IN_PROGRESS' || (record.currentStep ?? 1) > 1)) {
      return 'IN_PROGRESS';
    }
    return 'ASSIGNED';
  }

  if (assignment.contentType === 'PUZZLE' && assignment.puzzleId) {
    const puzzleIdStr =
      typeof assignment.puzzleId === 'string'
        ? assignment.puzzleId
        : assignment.puzzleId.toString();
    const attempt = puzzleAttemptMap.get(`${studentId}:${puzzleIdStr}`);

    if (attempt && attempt.solvedAny) {
      return 'COMPLETED';
    }
    if (isOverdue) {
      return 'OVERDUE';
    }
    if (attempt && attempt.attemptCount > 0) {
      return 'IN_PROGRESS';
    }
    return 'ASSIGNED';
  }

  return 'ASSIGNED';
}

/**
 * Batch-load lesson progress and puzzle attempt lookup maps for a set of
 * students and assignment targets so controllers/services never run N+1 queries.
 */
export async function buildAssignmentProgressMaps(
  studentIds: Types.ObjectId[],
  assignments: Array<{
    contentType: 'LESSON' | 'PUZZLE';
    lessonId?: Types.ObjectId | { _id: Types.ObjectId } | null;
    puzzleId?: Types.ObjectId | { _id: Types.ObjectId } | null;
  }>
): Promise<{
  lessonProgressMap: Map<string, LessonProgressRecord>;
  puzzleAttemptMap: Map<string, PuzzleAttemptAggregate>;
}> {
  const lessonProgressMap = new Map<string, LessonProgressRecord>();
  const puzzleAttemptMap = new Map<string, PuzzleAttemptAggregate>();

  if (studentIds.length === 0 || assignments.length === 0) {
    return { lessonProgressMap, puzzleAttemptMap };
  }

  const lessonIds: Types.ObjectId[] = [];
  const puzzleIds: Types.ObjectId[] = [];
  const seenLessonIds = new Set<string>();
  const seenPuzzleIds = new Set<string>();

  for (const a of assignments) {
    if (a.contentType === 'LESSON' && a.lessonId) {
      const id = '_id' in a.lessonId ? a.lessonId._id : a.lessonId;
      const key = id.toString();
      if (!seenLessonIds.has(key)) {
        seenLessonIds.add(key);
        lessonIds.push(id);
      }
    } else if (a.contentType === 'PUZZLE' && a.puzzleId) {
      const id = '_id' in a.puzzleId ? a.puzzleId._id : a.puzzleId;
      const key = id.toString();
      if (!seenPuzzleIds.has(key)) {
        seenPuzzleIds.add(key);
        puzzleIds.push(id);
      }
    }
  }

  const [lessonRows, puzzleAgg] = await Promise.all([
    lessonIds.length > 0
      ? StudentLessonProgress.find({
          studentId: { $in: studentIds },
          lessonId: { $in: lessonIds },
        })
          .select('studentId lessonId status isCompleted currentStep')
          .lean()
      : Promise.resolve([]),
    puzzleIds.length > 0
      ? PuzzleAttempt.aggregate([
          {
            $match: {
              studentId: { $in: studentIds },
              puzzleId: { $in: puzzleIds },
            },
          },
          {
            $group: {
              _id: { studentId: '$studentId', puzzleId: '$puzzleId' },
              solvedAny: { $max: '$solved' },
              attemptCount: { $sum: 1 },
            },
          },
        ])
      : Promise.resolve([]),
  ]);

  for (const row of lessonRows) {
    lessonProgressMap.set(
      `${row.studentId.toString()}:${row.lessonId.toString()}`,
      {
        status: row.status,
        isCompleted: row.isCompleted,
        currentStep: row.currentStep,
      }
    );
  }

  for (const row of puzzleAgg) {
    puzzleAttemptMap.set(
      `${row._id.studentId.toString()}:${row._id.puzzleId.toString()}`,
      {
        solvedAny: Boolean(row.solvedAny),
        attemptCount: Number(row.attemptCount || 0),
      }
    );
  }

  return { lessonProgressMap, puzzleAttemptMap };
}

function formatGameOutcomeSummary(
  game: Pick<
    IGame,
    | 'whitePlayerId'
    | 'blackPlayerId'
    | 'whiteIsAI'
    | 'blackIsAI'
    | 'aiLevel'
    | 'gameMode'
    | 'result'
    | 'terminationReason'
  >,
  playerUserIdStr: string,
  studentDisplayName: string
): { outcome: 'WIN' | 'LOSS' | 'DRAW'; title: string; summary: string } {
  const isWhite = game.whitePlayerId?.toString() === playerUserIdStr;
  const modeLabel =
    game.gameMode === 'MULTIPLAYER'
      ? 'Online Match'
      : game.gameMode === 'TOURNAMENT'
        ? 'Tournament Match'
        : game.gameMode === 'AI'
          ? `AI Coach (${game.aiLevel || 'Standard'})`
          : 'Practice Game';

  let outcome: 'WIN' | 'LOSS' | 'DRAW' = 'DRAW';
  let verb = 'drew';
  if (game.result === 'WHITE_WON') {
    outcome = isWhite ? 'WIN' : 'LOSS';
    verb = isWhite ? 'won' : 'played';
  } else if (game.result === 'BLACK_WON') {
    outcome = isWhite ? 'LOSS' : 'WIN';
    verb = isWhite ? 'played' : 'won';
  }

  const reasonLabel = game.terminationReason
    ? game.terminationReason.replace(/_/g, ' ').toLowerCase()
    : 'completed';

  return {
    outcome,
    title: `${modeLabel}: ${outcome === 'WIN' ? 'Victory' : outcome === 'DRAW' ? 'Draw' : 'Completed'}`,
    summary: `${studentDisplayName} ${verb} a ${modeLabel.toLowerCase()} (${reasonLabel})`,
  };
}

export class ActivityService {
  /**
   * Build a bounded, chronologically sorted, normalized activity feed from
   * real learning, puzzle, game, tournament, and badge records.
   */
  static async getStudentActivityFeed(
    students: StudentFeedRef[],
    limit = 20
  ): Promise<NormalizedActivityItem[]> {
    if (students.length === 0) {
      return [];
    }

    const safeLimit = Math.min(Math.max(1, limit), 50);
    const profileIds = students.map((s) => s._id);
    const userIds = students.map((s) => s.userId);

    const nameByProfileId = new Map<string, string>();
    const refByUserId = new Map<string, { profileId: string; displayName: string }>();

    for (const s of students) {
      const pid = s._id.toString();
      nameByProfileId.set(pid, s.displayName);
      refByUserId.set(s.userId.toString(), { profileId: pid, displayName: s.displayName });
    }

    const [lessonRows, puzzleRows, gameRows, tournamentRows, badgeRows] = await Promise.all([
      StudentLessonProgress.find({
        studentId: { $in: profileIds },
        isCompleted: true,
      })
        .sort({ completedAt: -1, updatedAt: -1 })
        .limit(safeLimit)
        .populate('lessonId', 'title category difficulty')
        .lean(),

      PuzzleAttempt.find({
        studentId: { $in: profileIds },
        solved: true,
      })
        .sort({ completedAt: -1, updatedAt: -1 })
        .limit(safeLimit)
        .populate('puzzleId', 'title theme difficulty')
        .lean(),

      Game.find({
        $or: [{ whitePlayerId: { $in: userIds } }, { blackPlayerId: { $in: userIds } }],
        result: { $ne: 'IN_PROGRESS' },
      })
        .sort({ completedAt: -1, updatedAt: -1 })
        .limit(safeLimit)
        .lean(),

      TournamentParticipant.find({
        studentId: { $in: profileIds },
      })
        .sort({ updatedAt: -1 })
        .limit(safeLimit)
        .populate('tournamentId', 'name status completedAt')
        .lean(),

      StudentBadge.find({
        studentId: { $in: profileIds },
      })
        .sort({ unlockedAt: -1, createdAt: -1 })
        .limit(safeLimit)
        .lean(),
    ]);

    const badgeCodes = Array.from(new Set(badgeRows.map((b) => b.badgeCode)));
    const badges = badgeCodes.length
      ? await Badge.find({ badgeCode: { $in: badgeCodes } })
          .select('badgeCode name category icon')
          .lean()
      : [];
    const badgeMap = new Map(badges.map((b) => [b.badgeCode, b]));

    const items: NormalizedActivityItem[] = [];

    for (const row of lessonRows) {
      const pid = row.studentId.toString();
      const studentName = nameByProfileId.get(pid) || 'Student';
      const lesson = row.lessonId as unknown as {
        title?: string;
        category?: string;
        difficulty?: string;
      } | null;
      const lessonTitle = lesson?.title || 'Chess Lesson';
      const ts = row.completedAt || row.updatedAt || row.createdAt;
      items.push({
        id: `lesson-${row._id.toString()}`,
        studentId: pid,
        studentName,
        type: 'LESSON_COMPLETED',
        title: lessonTitle,
        summary: `${studentName} completed lesson "${lessonTitle}"`,
        timestamp: new Date(ts).toISOString(),
        metadata: {
          category: lesson?.category || null,
          difficulty: lesson?.difficulty || null,
        },
      });
    }

    for (const row of puzzleRows) {
      const pid = row.studentId.toString();
      const studentName = nameByProfileId.get(pid) || 'Student';
      const puzzle = row.puzzleId as unknown as {
        title?: string;
        theme?: string;
        difficulty?: number;
      } | null;
      const puzzleTitle = puzzle?.title || 'Tactical Puzzle';
      const ts = row.completedAt || row.updatedAt || row.createdAt;
      items.push({
        id: `puzzle-${row._id.toString()}`,
        studentId: pid,
        studentName,
        type: 'PUZZLE_SOLVED',
        title: puzzleTitle,
        summary: `${studentName} solved puzzle "${puzzleTitle}"`,
        timestamp: new Date(ts).toISOString(),
        metadata: {
          theme: puzzle?.theme || null,
          difficulty: puzzle?.difficulty || null,
        },
      });
    }

    for (const game of gameRows) {
      const whiteUid = game.whitePlayerId?.toString();
      const blackUid = game.blackPlayerId?.toString();
      const matchedRefs = [whiteUid, blackUid]
        .filter((uid): uid is string => Boolean(uid && refByUserId.has(uid)))
        .map((uid) => ({ uid, ref: refByUserId.get(uid)! }));

      const seenProfiles = new Set<string>();
      const ts = game.completedAt || game.updatedAt || game.createdAt;

      for (const { uid, ref } of matchedRefs) {
        if (seenProfiles.has(ref.profileId)) continue;
        seenProfiles.add(ref.profileId);

        const formatted = formatGameOutcomeSummary(game, uid, ref.displayName);
        items.push({
          id: `game-${game._id.toString()}-${ref.profileId}`,
          studentId: ref.profileId,
          studentName: ref.displayName,
          type: 'GAME_COMPLETED',
          title: formatted.title,
          summary: formatted.summary,
          timestamp: new Date(ts).toISOString(),
          metadata: {
            gameId: game._id.toString(),
            gameMode: game.gameMode,
            result: game.result,
            outcome: formatted.outcome,
          },
        });
      }
    }

    for (const part of tournamentRows) {
      const pid = part.studentId.toString();
      const studentName = nameByProfileId.get(pid) || 'Student';
      const t = part.tournamentId as unknown as {
        name?: string;
        status?: string;
        completedAt?: Date | null;
      } | null;
      if (!t) continue;

      const isCompleted = t.status === 'COMPLETED';
      const ts = isCompleted
        ? t.completedAt || part.updatedAt || part.joinedAt
        : part.joinedAt || part.createdAt;

      items.push({
        id: `tournament-${part._id.toString()}`,
        studentId: pid,
        studentName,
        type: isCompleted ? 'TOURNAMENT_COMPLETED' : 'TOURNAMENT_JOINED',
        title: t.name || 'Academy Tournament',
        summary: isCompleted
          ? part.status === 'CHAMPION'
            ? `${studentName} won champion title in "${t.name}"`
            : `${studentName} competed in "${t.name}" (${part.wins}W-${part.losses}L)`
          : `${studentName} registered for "${t.name}"`,
        timestamp: new Date(ts).toISOString(),
        metadata: {
          status: part.status,
          wins: part.wins,
          losses: part.losses,
          rank: part.rank,
        },
      });
    }

    for (const sb of badgeRows) {
      const pid = sb.studentId.toString();
      const studentName = nameByProfileId.get(pid) || 'Student';
      const badge = badgeMap.get(sb.badgeCode);
      const badgeName = badge?.name || sb.badgeCode;
      const ts = sb.unlockedAt || sb.createdAt;
      items.push({
        id: `badge-${sb._id.toString()}`,
        studentId: pid,
        studentName,
        type: 'BADGE_EARNED',
        title: badgeName,
        summary: `${studentName} earned badge "${badgeName}"`,
        timestamp: new Date(ts).toISOString(),
        metadata: {
          badgeCode: sb.badgeCode,
          icon: badge?.icon || '🏆',
          category: badge?.category || null,
        },
      });
    }

    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return items.slice(0, safeLimit);
  }

  /**
   * Build safe, PII-free educational progress details for a single student.
   * Shared by both teacher student detail views and parent child views.
   */
  static async buildSafeStudentDetail(student: IStudentProfile) {
    const studentId = student._id;
    const userId = student.userId;

    const [
      userRow,
      lessonProgressRows,
      totalPublishedLessons,
      recentPuzzleAttempts,
      puzzleStatsAgg,
      recentGames,
      tournamentParts,
      allBadges,
      unlockedBadges,
      recentActivity,
      adaptiveInsights,
    ] = await Promise.all([
      User.findById(userId).select('username').lean(),
      StudentLessonProgress.find({ studentId })
        .sort({ updatedAt: -1 })
        .populate('lessonId', 'title category difficulty order xpReward')
        .lean(),
      Lesson.countDocuments({ isPublished: true }),
      PuzzleAttempt.find({ studentId })
        .sort({ createdAt: -1 })
        .limit(15)
        .populate('puzzleId', 'title theme difficulty')
        .lean(),
      PuzzleAttempt.aggregate([
        { $match: { studentId } },
        {
          $group: {
            _id: '$studentId',
            totalAttempts: { $sum: 1 },
            solvedAttempts: { $sum: { $cond: ['$solved', 1, 0] } },
            totalMistakes: { $sum: '$mistakes' },
            totalHintsUsed: { $sum: '$hintsUsed' },
          },
        },
      ]),
      Game.find({
        $or: [{ whitePlayerId: userId }, { blackPlayerId: userId }],
        result: { $ne: 'IN_PROGRESS' },
      })
        .sort({ completedAt: -1, updatedAt: -1 })
        .limit(10)
        .lean(),
      TournamentParticipant.find({ studentId })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('tournamentId', 'name status format startDate completedAt')
        .lean(),
      Badge.find().sort({ category: 1, name: 1 }).lean(),
      StudentBadge.find({ studentId }).lean(),
      ActivityService.getStudentActivityFeed(
        [{ _id: student._id, userId: student.userId, displayName: student.displayName }],
        20
      ),
      import('./recommendation.service').then(({ RecommendationService }) =>
        RecommendationService.getRoleInsightsSummary(studentId)
      ),
    ]);

    const opponentUserIds = Array.from(
      new Set(
        recentGames
          .flatMap((g) => [g.whitePlayerId?.toString(), g.blackPlayerId?.toString()])
          .filter((id): id is string => Boolean(id && id !== userId.toString()))
      )
    );
    const opponentProfiles = opponentUserIds.length
      ? await StudentProfile.find({
          userId: { $in: opponentUserIds.map((id) => new Types.ObjectId(id)) },
        })
          .select('userId displayName avatar')
          .lean()
      : [];
    const opponentNameMap = new Map(
      opponentProfiles.map((p) => [p.userId.toString(), p.displayName])
    );

    const xpInfo = GamificationService.getXpProgress(student.xp);
    const completedLessons = lessonProgressRows.filter(
      (lp) => lp.isCompleted || lp.status === 'COMPLETED'
    );
    const inProgressLessons = lessonProgressRows.filter(
      (lp) => !lp.isCompleted && lp.status === 'IN_PROGRESS'
    );

    const puzzleAgg = puzzleStatsAgg[0] || {
      totalAttempts: 0,
      solvedAttempts: 0,
      totalMistakes: 0,
      totalHintsUsed: 0,
    };
    const puzzleAccuracy =
      puzzleAgg.totalAttempts > 0
        ? Math.round((puzzleAgg.solvedAttempts / puzzleAgg.totalAttempts) * 100)
        : 0;

    const winRate =
      student.gamesPlayed > 0
        ? Math.round((student.gamesWon / student.gamesPlayed) * 100)
        : 0;

    const unlockedMap = new Map(
      unlockedBadges.map((b) => [b.badgeCode, b.unlockedAt || b.createdAt])
    );

    return {
      student: {
        id: student._id.toString(),
        username: userRow?.username || '',
        displayName: student.displayName,
        avatar: student.avatar,
        rating: student.chessRating,
        level: student.level,
        xp: student.xp,
        xpProgress: {
          currentLevel: xpInfo.currentLevel,
          totalXp: student.xp,
          xpInCurrentLevel: xpInfo.xpInCurrentLevel,
          xpRequiredForNextLevel: xpInfo.xpNeededForNextLevel,
          percentage: xpInfo.progressPercent,
          xpRemaining: Math.max(0, xpInfo.xpNeededForNextLevel - xpInfo.xpInCurrentLevel),
        },
        streak: {
          current: student.currentStreak,
          longest: student.longestStreak,
          lastActiveDate: student.lastActiveDate
            ? student.lastActiveDate.toISOString()
            : null,
        },
        stats: {
          gamesPlayed: student.gamesPlayed,
          gamesWon: student.gamesWon,
          gamesLost: student.gamesLost,
          gamesDrawn: student.gamesDrawn,
          winRate,
          puzzlesSolved: student.puzzlesSolved,
          puzzleAttempts: puzzleAgg.totalAttempts,
          puzzleAccuracy,
          lessonsCompleted: completedLessons.length,
          totalPublishedLessons,
          lessonProgressPercentage:
            totalPublishedLessons > 0
              ? Math.round((completedLessons.length / totalPublishedLessons) * 100)
              : 0,
          tournamentsPlayed: tournamentParts.length,
        },
      },
      learning: {
        completedCount: completedLessons.length,
        inProgressCount: inProgressLessons.length,
        totalPublished: totalPublishedLessons,
        completionPercentage:
          totalPublishedLessons > 0
            ? Math.round((completedLessons.length / totalPublishedLessons) * 100)
            : 0,
        lessons: lessonProgressRows
          .filter((lp) => lp.lessonId)
          .map((lp) => {
            const lesson = lp.lessonId as unknown as {
              _id: Types.ObjectId;
              title: string;
              category: string;
              difficulty: string;
              order: number;
              xpReward: number;
            };
            return {
              lessonId: lesson._id.toString(),
              title: lesson.title,
              category: lesson.category,
              difficulty: lesson.difficulty,
              status: lp.status,
              isCompleted: lp.isCompleted,
              score: lp.score,
              completedAt: lp.completedAt ? lp.completedAt.toISOString() : null,
            };
          }),
      },
      puzzles: {
        solvedCount: student.puzzlesSolved,
        totalAttempts: puzzleAgg.totalAttempts,
        solvedAttempts: puzzleAgg.solvedAttempts,
        accuracy: puzzleAccuracy,
        recentAttempts: recentPuzzleAttempts
          .filter((pa) => pa.puzzleId)
          .map((pa) => {
            const puzzle = pa.puzzleId as unknown as {
              _id: Types.ObjectId;
              title: string;
              theme: string;
              difficulty: number;
            };
            return {
              id: pa._id.toString(),
              puzzleId: puzzle._id.toString(),
              title: puzzle.title,
              theme: puzzle.theme,
              difficulty: puzzle.difficulty,
              solved: pa.solved,
              mistakes: pa.mistakes,
              hintsUsed: pa.hintsUsed,
              score: pa.score,
              createdAt: pa.createdAt.toISOString(),
            };
          }),
      },
      chess: {
        rating: student.chessRating,
        gamesPlayed: student.gamesPlayed,
        gamesWon: student.gamesWon,
        gamesLost: student.gamesLost,
        gamesDrawn: student.gamesDrawn,
        winRate,
        recentGames: recentGames.map((g) => {
          const isWhite = g.whitePlayerId?.toString() === userId.toString();
          const opponentId = isWhite
            ? g.blackPlayerId?.toString()
            : g.whitePlayerId?.toString();
          const opponentIsAI = isWhite ? g.blackIsAI : g.whiteIsAI;
          const opponentName = opponentIsAI
            ? `AI Coach (${g.aiLevel || 'Standard'})`
            : (opponentId && opponentNameMap.get(opponentId)) || 'Academy Player';

          let outcome: 'WIN' | 'LOSS' | 'DRAW' = 'DRAW';
          if (g.result === 'WHITE_WON') outcome = isWhite ? 'WIN' : 'LOSS';
          else if (g.result === 'BLACK_WON') outcome = isWhite ? 'LOSS' : 'WIN';

          return {
            id: g._id.toString(),
            gameMode: g.gameMode,
            playerColor: isWhite ? 'WHITE' : 'BLACK',
            opponentName,
            result: g.result,
            outcome,
            terminationReason: g.terminationReason,
            moveCount: g.moves.length,
            completedAt: (g.completedAt || g.updatedAt).toISOString(),
          };
        }),
        tournaments: tournamentParts
          .filter((tp) => tp.tournamentId)
          .map((tp) => {
            const t = tp.tournamentId as unknown as {
              _id: Types.ObjectId;
              name: string;
              status: string;
              format: string;
              startDate: Date;
              completedAt?: Date | null;
            };
            return {
              tournamentId: t._id.toString(),
              name: t.name,
              tournamentStatus: t.status,
              participantStatus: tp.status,
              wins: tp.wins,
              losses: tp.losses,
              rank: tp.rank,
              joinedAt: tp.joinedAt.toISOString(),
            };
          }),
      },
      badges: allBadges.map((b) => {
        const unlockedAt = unlockedMap.get(b.badgeCode);
        return {
          badgeCode: b.badgeCode,
          name: b.name,
          description: b.description,
          icon: b.icon,
          category: b.category,
          isUnlocked: Boolean(unlockedAt),
          unlockedAt: unlockedAt ? new Date(unlockedAt).toISOString() : null,
        };
      }),
      recentActivity,
      adaptive: adaptiveInsights,
    };
  }
}
