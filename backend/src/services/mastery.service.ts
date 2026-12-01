import { Types } from 'mongoose';
import {
  EvidenceSourceType,
  Game,
  Lesson,
  MasteryEvidence,
  PerformanceOutcome,
  Puzzle,
  PuzzleAttempt,
  StudentLessonProgress,
  StudentProfile,
  StudentSkillMastery,
} from '../models';
import { LessonCategory, LessonDifficulty } from '../models/Lesson';
import { PuzzleTheme } from '../models/Puzzle';
import {
  getLessonSkills,
  getPuzzleSkills,
  isValidSkillId,
  SKILL_IDS,
  SKILL_TAXONOMY,
  SkillCategory,
  SkillId,
  WEAKNESS_MASTERY_THRESHOLD,
} from '../config/skills';
import { createHttpError } from './activity.service';

export const MASTERY_ALGORITHM_VERSION = '1.0.0-deterministic';
export const INITIAL_MASTERY_PRIOR = 50;
const RECENT_WINDOW_SIZE = 10;

function clamp(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Compute interpretable confidence in [0, 1) from distinct evidence count.
 * Uses hyperbolic saturation: evidence / (evidence + 4)
 * - 0 items -> 0.00
 * - 1 item  -> 0.20
 * - 4 items -> 0.50
 * - 8 items -> 0.67
 * - 16 items -> 0.80
 */
export function computeConfidence(evidenceCount: number): number {
  const safeCount = Math.max(0, evidenceCount);
  return Number((safeCount / (safeCount + 4)).toFixed(2));
}

/**
 * Deterministic puzzle mastery delta before confidence damping.
 * Distinguishes difficult clean solves from easy hint/mistake solves and failures.
 */
export function computePuzzleDelta(input: {
  solved: boolean;
  difficulty: number;
  mistakes: number;
  hintsUsed: number;
  attemptsCount: number;
}): { rawDelta: number; outcome: PerformanceOutcome } {
  const clampedDiff = clamp(400, 2000, input.difficulty || 700);
  const mistakes = Math.max(0, input.mistakes || 0);
  const hintsUsed = Math.max(0, input.hintsUsed || 0);
  const retries = Math.max(0, (input.attemptsCount || 1) - 1);

  if (input.solved) {
    // Difficulty multiplier ranges 0.80 (elo 400) -> 1.50 (elo 2000)
    const difficultyFactor = 0.8 + ((clampedDiff - 400) / 1600) * 0.7;
    const baseGain = 12 * difficultyFactor;
    const penalties = mistakes * 3.5 + hintsUsed * 3.0 + retries * 2.0;
    const net = baseGain - penalties;

    // A clean solve with zero hints/mistakes always earns >= +2 mastery
    const bounded =
      mistakes === 0 && hintsUsed === 0
        ? Math.max(2, Math.min(18, Math.round(net)))
        : clamp(-6, 16, Math.round(net));

    const outcome: PerformanceOutcome =
      bounded >= 6 ? 'POSITIVE' : bounded >= 1 ? 'MIXED' : 'NEGATIVE';
    return { rawDelta: bounded, outcome };
  }

  // Failed / struggled puzzle attempt: harder drop when failing easier puzzles
  const easinessFactor = 1.3 - ((clampedDiff - 400) / 1600) * 0.5;
  const rawPenalty = -(9 * easinessFactor + Math.min(4, mistakes) * 1.5 + Math.min(3, hintsUsed));
  return {
    rawDelta: clamp(-18, -5, Math.round(rawPenalty)),
    outcome: 'NEGATIVE',
  };
}

/**
 * Deterministic lesson mastery delta.
 * First completion rewards structured study; repeats give smaller reinforcement.
 */
export function computeLessonDelta(input: {
  difficulty: LessonDifficulty;
  score: number;
  isRepeat?: boolean;
}): { rawDelta: number; outcome: PerformanceOutcome } {
  if (input.isRepeat) {
    return { rawDelta: 3, outcome: 'POSITIVE' };
  }
  const diffMult =
    input.difficulty === 'ADVANCED'
      ? 1.35
      : input.difficulty === 'INTERMEDIATE'
        ? 1.2
        : 1.0;
  const scoreRatio = clamp(0.4, 1, (input.score || 100) / 100);
  const delta = clamp(6, 18, Math.round((8 + 4 * scoreRatio) * diffMult));
  return { rawDelta: delta, outcome: 'POSITIVE' };
}

/**
 * Deterministic match mastery delta from real chess game outcomes.
 */
export function computeGameDelta(input: {
  outcome: 'WIN' | 'DRAW' | 'LOSS';
  moveCount: number;
  aiLevel?: string | null;
  isTournament?: boolean;
}): { rawDelta: number; outcome: PerformanceOutcome } {
  const highStakesBonus =
    input.isTournament || input.aiLevel === 'HARD' || input.aiLevel === 'ADVANCED'
      ? 2
      : 0;

  if (input.outcome === 'WIN') {
    return { rawDelta: 6 + highStakesBonus, outcome: 'POSITIVE' };
  }
  if (input.outcome === 'DRAW') {
    return { rawDelta: 2 + Math.floor(highStakesBonus / 2), outcome: 'MIXED' };
  }
  // Fighting a longer game (>= 25 plies) softens loss impact vs quick blunder
  const longGameGrace = input.moveCount >= 25 ? 2 : 0;
  return { rawDelta: -5 + longGameGrace, outcome: 'NEGATIVE' };
}

export function getMasteryBand(
  score: number,
  evidenceCount: number
): 'Unassessed' | 'Developing' | 'Practicing' | 'Strong' | 'Mastered' {
  if (evidenceCount === 0) return 'Unassessed';
  if (score >= 80) return 'Mastered';
  if (score >= 65) return 'Strong';
  if (score >= 45) return 'Practicing';
  return 'Developing';
}

export interface StudentSkillMasteryDTO {
  skillId: SkillId;
  name: string;
  category: SkillCategory;
  description: string;
  childFriendlyGoal: string;
  difficultyTier: 1 | 2 | 3;
  prerequisites: SkillId[];
  masteryScore: number;
  confidence: number;
  evidenceCount: number;
  successCount: number;
  failureCount: number;
  totalMistakes: number;
  totalHintsUsed: number;
  statusLabel: 'Unassessed' | 'Developing' | 'Practicing' | 'Strong' | 'Mastered';
  recentTrend: number;
  lastPracticedAt: string | null;
  lastEvaluatedAt: string | null;
  recentPerformance: Array<{
    sourceType: EvidenceSourceType;
    outcome: PerformanceOutcome;
    scoreDelta: number;
    resultingScore: number;
    mistakes: number;
    hintsUsed: number;
    recordedAt: string;
  }>;
}

export interface WeaknessDTO {
  skill: SkillId;
  skillName: string;
  category: SkillCategory;
  masteryScore: number;
  confidence: number;
  evidenceCount: number;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  weaknessScore: number;
  reason: string;
  childFriendlyReason: string;
}

export class MasteryService {
  private static skillLocks = new Map<string, Promise<unknown>>();

  private static async runWithSkillLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.skillLocks.get(key) || Promise.resolve();
    const next = previous.catch(() => undefined).then(() => fn());
    this.skillLocks.set(key, next);
    try {
      return await next;
    } finally {
      if (this.skillLocks.get(key) === next) {
        this.skillLocks.delete(key);
      }
    }
  }

  /**
   * Apply a single skill evidence update atomically and idempotently.
   * Formula:
   *   volatilityFactor = 1.0 - 0.35 * currentConfidence
   *   newMastery = clamp(0, 100, currentMastery + round(rawDelta * volatilityFactor))
   */
  static async applySkillEvidence(input: {
    studentId: string | Types.ObjectId;
    skillId: SkillId;
    evidenceKey: string;
    sourceType: EvidenceSourceType;
    sourceId: string;
    rawDelta: number;
    outcome: PerformanceOutcome;
    mistakes?: number;
    hintsUsed?: number;
    difficulty?: number;
    summary: string;
    occurredAt?: Date;
  }): Promise<{
    updated: boolean;
    duplicatePrevented: boolean;
    masteryScore: number;
    confidence: number;
  }> {
    const lockKey = `${input.studentId.toString()}:${input.skillId}`;
    return this.runWithSkillLock(lockKey, () => this.applySkillEvidenceLocked(input));
  }

  private static async applySkillEvidenceLocked(input: {
    studentId: string | Types.ObjectId;
    skillId: SkillId;
    evidenceKey: string;
    sourceType: EvidenceSourceType;
    sourceId: string;
    rawDelta: number;
    outcome: PerformanceOutcome;
    mistakes?: number;
    hintsUsed?: number;
    difficulty?: number;
    summary: string;
    occurredAt?: Date;
  }): Promise<{
    updated: boolean;
    duplicatePrevented: boolean;
    masteryScore: number;
    confidence: number;
  }> {
    const sidStr = input.studentId.toString();
    if (!Types.ObjectId.isValid(sidStr)) {
      throw createHttpError(400, 'Invalid student identifier');
    }
    if (!isValidSkillId(input.skillId)) {
      throw createHttpError(400, `Invalid skill identifier: ${input.skillId}`);
    }

    const studentObjId = new Types.ObjectId(sidStr);
    const studentExists = await StudentProfile.exists({ _id: studentObjId });
    if (!studentExists) {
      throw createHttpError(404, 'Student profile not found');
    }

    // Fast pre-check avoids unnecessary writes on retries
    const existingEvidence = await MasteryEvidence.findOne({
      studentId: studentObjId,
      skillId: input.skillId,
      evidenceKey: input.evidenceKey,
    })
      .select('newScore')
      .lean();

    if (existingEvidence) {
      const currentRow = await StudentSkillMastery.findOne({
        studentId: studentObjId,
        skillId: input.skillId,
      })
        .select('masteryScore confidence')
        .lean();
      return {
        updated: false,
        duplicatePrevented: true,
        masteryScore: currentRow?.masteryScore ?? existingEvidence.newScore,
        confidence: currentRow?.confidence ?? 0,
      };
    }

    // Ensure skill mastery document exists cleanly
    const doc = await StudentSkillMastery.findOneAndUpdate(
      { studentId: studentObjId, skillId: input.skillId },
      {
        $setOnInsert: {
          studentId: studentObjId,
          skillId: input.skillId,
          masteryScore: INITIAL_MASTERY_PRIOR,
          confidence: 0,
          evidenceCount: 0,
          successCount: 0,
          failureCount: 0,
          totalMistakes: 0,
          totalHintsUsed: 0,
          lastEvaluatedAt: null,
          lastPracticedAt: null,
          recentPerformance: [],
        },
      },
      { upsert: true, new: true }
    );

    const previousScore = doc.masteryScore;
    const volatilityFactor = 1.0 - 0.35 * doc.confidence;
    let scaledDelta = Math.round(input.rawDelta * volatilityFactor);
    if (scaledDelta === 0 && input.rawDelta > 0 && previousScore < 100) scaledDelta = 1;
    if (scaledDelta === 0 && input.rawDelta < 0 && previousScore > 0) scaledDelta = -1;

    const newScore = clamp(0, 100, previousScore + scaledDelta);
    const actualDelta = newScore - previousScore;
    const nextEvidenceCount = doc.evidenceCount + 1;
    const nextConfidence = computeConfidence(nextEvidenceCount);
    const now = input.occurredAt || new Date();

    // Insert unique idempotency ledger entry BEFORE mutating mastery metrics
    try {
      await MasteryEvidence.create({
        studentId: studentObjId,
        skillId: input.skillId,
        evidenceKey: input.evidenceKey,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        delta: actualDelta,
        previousScore,
        newScore,
        summary: input.summary,
        recordedAt: now,
      });
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000
      ) {
        return {
          updated: false,
          duplicatePrevented: true,
          masteryScore: doc.masteryScore,
          confidence: doc.confidence,
        };
      }
      throw err;
    }

    const entry = {
      evidenceKey: input.evidenceKey,
      sourceType: input.sourceType,
      outcome: input.outcome,
      scoreDelta: actualDelta,
      resultingScore: newScore,
      mistakes: input.mistakes || 0,
      hintsUsed: input.hintsUsed || 0,
      difficulty: input.difficulty || 700,
      recordedAt: now,
    };

    const nextRecent = [...doc.recentPerformance, entry].slice(-RECENT_WINDOW_SIZE);

    doc.masteryScore = newScore;
    doc.confidence = nextConfidence;
    doc.evidenceCount = nextEvidenceCount;
    if (input.outcome === 'POSITIVE') doc.successCount += 1;
    if (input.outcome === 'NEGATIVE') doc.failureCount += 1;
    doc.totalMistakes += input.mistakes || 0;
    doc.totalHintsUsed += input.hintsUsed || 0;
    doc.lastEvaluatedAt = now;
    doc.lastPracticedAt = now;
    doc.recentPerformance = nextRecent;

    await doc.save();

    return {
      updated: true,
      duplicatePrevented: false,
      masteryScore: newScore,
      confidence: nextConfidence,
    };
  }

  /**
   * Process a completed or failed puzzle attempt across all mapped puzzle skills.
   */
  static async recordPuzzleAttempt(input: {
    studentId: string | Types.ObjectId;
    attemptId: string;
    puzzleId: string;
    solved: boolean;
    difficulty: number;
    theme: PuzzleTheme;
    skills?: string[];
    title?: string;
    mistakes: number;
    hintsUsed: number;
    attemptsCount: number;
    completedAt?: Date;
  }) {
    const mappedSkills = getPuzzleSkills({
      skills: input.skills,
      theme: input.theme,
      difficulty: input.difficulty,
      title: input.title,
    });

    const { rawDelta, outcome } = computePuzzleDelta({
      solved: input.solved,
      difficulty: input.difficulty,
      mistakes: input.mistakes,
      hintsUsed: input.hintsUsed,
      attemptsCount: input.attemptsCount,
    });

    const keyPrefix = input.solved ? 'PUZZLE_SOLVED' : 'PUZZLE_FAILED';
    const evidenceKey = `${keyPrefix}:${input.attemptId}`;
    const summary = input.solved
      ? `Solved "${input.title || input.theme}" puzzle (mistakes: ${input.mistakes}, hints: ${input.hintsUsed})`
      : `Struggled on "${input.title || input.theme}" puzzle (mistakes: ${input.mistakes}, hints: ${input.hintsUsed})`;

    const results = [];
    for (const skillId of mappedSkills) {
      const res = await this.applySkillEvidence({
        studentId: input.studentId,
        skillId,
        evidenceKey,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: input.attemptId,
        rawDelta,
        outcome,
        mistakes: input.mistakes,
        hintsUsed: input.hintsUsed,
        difficulty: input.difficulty,
        summary,
        occurredAt: input.completedAt,
      });
      results.push({ skillId, ...res });
    }
    return results;
  }

  /**
   * Capture repeated in-attempt puzzle struggle so unfinished failed sessions still inform weaknesses.
   */
  static async recordPuzzleStruggle(input: {
    studentId: string | Types.ObjectId;
    attemptId: string;
    puzzleId: string;
    difficulty: number;
    theme: PuzzleTheme;
    skills?: string[];
    title?: string;
    mistakes: number;
    hintsUsed: number;
  }) {
    const mappedSkills = getPuzzleSkills({
      skills: input.skills,
      theme: input.theme,
      difficulty: input.difficulty,
      title: input.title,
    });

    const { rawDelta, outcome } = computePuzzleDelta({
      solved: false,
      difficulty: input.difficulty,
      mistakes: input.mistakes,
      hintsUsed: input.hintsUsed,
      attemptsCount: 1,
    });

    const results = [];
    for (const skillId of mappedSkills) {
      const res = await this.applySkillEvidence({
        studentId: input.studentId,
        skillId,
        evidenceKey: `PUZZLE_STRUGGLE:${input.attemptId}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: input.attemptId,
        rawDelta,
        outcome,
        mistakes: input.mistakes,
        hintsUsed: input.hintsUsed,
        difficulty: input.difficulty,
        summary: `Multiple mistakes on "${input.title || input.theme}" puzzle`,
      });
      results.push({ skillId, ...res });
    }
    return results;
  }

  static async recordLessonCompletion(input: {
    studentId: string | Types.ObjectId;
    lessonId: string;
    category: LessonCategory;
    difficulty: LessonDifficulty;
    slug?: string;
    title: string;
    skills?: string[];
    score: number;
    completedAt?: Date;
  }) {
    const mappedSkills = getLessonSkills({
      skills: input.skills,
      category: input.category,
      difficulty: input.difficulty,
      slug: input.slug,
      title: input.title,
    });

    const { rawDelta, outcome } = computeLessonDelta({
      difficulty: input.difficulty,
      score: input.score,
    });

    const diffNum =
      input.difficulty === 'ADVANCED'
        ? 1100
        : input.difficulty === 'INTERMEDIATE'
          ? 850
          : 600;

    const results = [];
    for (const skillId of mappedSkills) {
      const res = await this.applySkillEvidence({
        studentId: input.studentId,
        skillId,
        evidenceKey: `LESSON_COMPLETED:${input.lessonId}`,
        sourceType: 'LESSON_PROGRESS',
        sourceId: input.lessonId,
        rawDelta,
        outcome,
        difficulty: diffNum,
        summary: `Completed lesson "${input.title}" (${input.score}%)`,
        occurredAt: input.completedAt,
      });
      results.push({ skillId, ...res });
    }
    return results;
  }

  static async recordGameOutcome(input: {
    studentId: string | Types.ObjectId;
    gameId: string;
    outcome: 'WIN' | 'DRAW' | 'LOSS';
    terminationReason: string | null;
    moveCount: number;
    aiLevel?: string | null;
    gameMode: string;
    completedAt?: Date;
  }) {
    const isTournament = input.gameMode === 'TOURNAMENT';
    const { rawDelta, outcome } = computeGameDelta({
      outcome: input.outcome,
      moveCount: input.moveCount,
      aiLevel: input.aiLevel,
      isTournament,
    });

    const skills = new Set<SkillId>(['OPENING', 'TACTICS']);
    if (input.moveCount >= 10) skills.add('KING_SAFETY');
    if (input.moveCount >= 24) skills.add('ENDGAME');
    if (input.terminationReason === 'CHECKMATE') {
      skills.add('CHECKMATE');
      if (input.outcome === 'LOSS') skills.add('DEFENSE');
    }

    const sourceType: EvidenceSourceType = isTournament ? 'TOURNAMENT_RESULT' : 'GAME_RESULT';
    const evidenceKey = `GAME:${input.gameId}`;

    const results = [];
    for (const skillId of skills) {
      // Game updates carry softer half-weight compared to targeted skill puzzles
      const weightedDelta =
        rawDelta > 0
          ? Math.max(2, Math.round(rawDelta * 0.7))
          : Math.min(-1, Math.round(rawDelta * 0.7));

      const res = await this.applySkillEvidence({
        studentId: input.studentId,
        skillId,
        evidenceKey,
        sourceType,
        sourceId: input.gameId,
        rawDelta: weightedDelta,
        outcome,
        difficulty: 800,
        summary: `${input.gameMode} game ${input.outcome.toLowerCase()} (${input.terminationReason || 'completed'})`,
        occurredAt: input.completedAt,
      });
      results.push({ skillId, ...res });
    }
    return results;
  }

  static async recordTournamentChampion(input: {
    studentId: string | Types.ObjectId;
    tournamentId: string;
    tournamentName: string;
  }) {
    const skills: SkillId[] = ['TACTICS', 'CALCULATION', 'ENDGAME'];
    const results = [];
    for (const skillId of skills) {
      const res = await this.applySkillEvidence({
        studentId: input.studentId,
        skillId,
        evidenceKey: `TOURNAMENT_CHAMPION:${input.tournamentId}`,
        sourceType: 'TOURNAMENT_RESULT',
        sourceId: input.tournamentId,
        rawDelta: 6,
        outcome: 'POSITIVE',
        difficulty: 1000,
        summary: `Won tournament "${input.tournamentName}"`,
      });
      results.push({ skillId, ...res });
    }
    return results;
  }

  /**
   * Idempotently derive mastery records from pre-existing student history when
   * no adaptive evidence has been recorded for the student yet.
   */
  static async syncFromExistingActivity(studentId: string | Types.ObjectId): Promise<void> {
    const sid = new Types.ObjectId(studentId.toString());
    const hasEvidence = await MasteryEvidence.exists({ studentId: sid });
    if (hasEvidence) return;

    const student = await StudentProfile.findById(sid).select('_id userId').lean();
    if (!student) return;

    const [lessonRows, puzzleRows, gameRows] = await Promise.all([
      StudentLessonProgress.find({ studentId: sid, isCompleted: true })
        .sort({ completedAt: 1, createdAt: 1 })
        .lean(),
      PuzzleAttempt.find({ studentId: sid })
        .sort({ createdAt: 1 })
        .limit(50)
        .lean(),
      Game.find({
        $or: [{ whitePlayerId: student.userId }, { blackPlayerId: student.userId }],
        result: { $ne: 'IN_PROGRESS' },
      })
        .sort({ completedAt: 1, createdAt: 1 })
        .limit(30)
        .lean(),
    ]);

    const lessonIds = lessonRows.map((l) => l.lessonId);
    const puzzleIds = puzzleRows.map((p) => p.puzzleId);

    const [lessons, puzzles] = await Promise.all([
      lessonIds.length > 0 ? Lesson.find({ _id: { $in: lessonIds } }).lean() : Promise.resolve([]),
      puzzleIds.length > 0 ? Puzzle.find({ _id: { $in: puzzleIds } }).lean() : Promise.resolve([]),
    ]);

    const lessonMap = new Map(lessons.map((l) => [l._id.toString(), l]));
    const puzzleMap = new Map(puzzles.map((p) => [p._id.toString(), p]));

    for (const lp of lessonRows) {
      const lesson = lessonMap.get(lp.lessonId.toString());
      if (!lesson) continue;
      await this.recordLessonCompletion({
        studentId: sid,
        lessonId: lesson._id.toString(),
        category: lesson.category,
        difficulty: lesson.difficulty,
        slug: lesson.slug,
        title: lesson.title,
        skills: lesson.skills,
        score: lp.score,
        completedAt: lp.completedAt || lp.updatedAt,
      });
    }

    for (const pa of puzzleRows) {
      const puzzle = puzzleMap.get(pa.puzzleId.toString());
      if (!puzzle) continue;
      if (pa.solved || pa.status === 'FAILED' || pa.mistakes >= 2) {
        await this.recordPuzzleAttempt({
          studentId: sid,
          attemptId: pa._id.toString(),
          puzzleId: puzzle._id.toString(),
          solved: pa.solved,
          difficulty: puzzle.difficulty,
          theme: puzzle.theme,
          skills: puzzle.skills,
          title: puzzle.title,
          mistakes: pa.mistakes,
          hintsUsed: pa.hintsUsed,
          attemptsCount: pa.attemptsCount,
          completedAt: pa.completedAt || pa.updatedAt,
        });
      }
    }

    for (const g of gameRows) {
      const isWhite = g.whitePlayerId?.toString() === student.userId.toString();
      let outcome: 'WIN' | 'DRAW' | 'LOSS' = 'DRAW';
      if (g.result === 'WHITE_WON') outcome = isWhite ? 'WIN' : 'LOSS';
      else if (g.result === 'BLACK_WON') outcome = isWhite ? 'LOSS' : 'WIN';

      await this.recordGameOutcome({
        studentId: sid,
        gameId: g._id.toString(),
        outcome,
        terminationReason: g.terminationReason,
        moveCount: g.moves.length,
        aiLevel: g.aiLevel,
        gameMode: g.gameMode,
        completedAt: g.completedAt || g.updatedAt,
      });
    }
  }

  /**
   * Return merged skill mastery profile across the entire skill taxonomy.
   */
  static async getStudentMasteryProfile(
    studentId: string | Types.ObjectId,
    options?: { skipBackfill?: boolean }
  ): Promise<StudentSkillMasteryDTO[]> {
    const sidStr = studentId.toString();
    if (!Types.ObjectId.isValid(sidStr)) {
      throw createHttpError(400, 'Invalid student identifier');
    }
    const sid = new Types.ObjectId(sidStr);

    if (!options?.skipBackfill) {
      await this.syncFromExistingActivity(sid);
    }

    const rows = await StudentSkillMastery.find({ studentId: sid }).lean();
    const rowMap = new Map(rows.map((r) => [r.skillId, r]));

    return SKILL_IDS.map((skillId) => {
      const def = SKILL_TAXONOMY[skillId];
      const row = rowMap.get(skillId);
      const recent = row?.recentPerformance || [];
      const recentTrend = recent
        .slice(-3)
        .reduce((sum, item) => sum + (item.scoreDelta || 0), 0);

      const masteryScore = row?.masteryScore ?? INITIAL_MASTERY_PRIOR;
      const evidenceCount = row?.evidenceCount ?? 0;

      return {
        skillId,
        name: def.name,
        category: def.category,
        description: def.description,
        childFriendlyGoal: def.childFriendlyGoal,
        difficultyTier: def.difficultyTier,
        prerequisites: def.prerequisites,
        masteryScore,
        confidence: row?.confidence ?? 0,
        evidenceCount,
        successCount: row?.successCount ?? 0,
        failureCount: row?.failureCount ?? 0,
        totalMistakes: row?.totalMistakes ?? 0,
        totalHintsUsed: row?.totalHintsUsed ?? 0,
        statusLabel: getMasteryBand(masteryScore, evidenceCount),
        recentTrend,
        lastPracticedAt: row?.lastPracticedAt
          ? new Date(row.lastPracticedAt).toISOString()
          : null,
        lastEvaluatedAt: row?.lastEvaluatedAt
          ? new Date(row.lastEvaluatedAt).toISOString()
          : null,
        recentPerformance: recent.map((rp) => ({
          sourceType: rp.sourceType,
          outcome: rp.outcome,
          scoreDelta: rp.scoreDelta,
          resultingScore: rp.resultingScore,
          mistakes: rp.mistakes,
          hintsUsed: rp.hintsUsed,
          recordedAt: new Date(rp.recordedAt).toISOString(),
        })),
      };
    });
  }

  /**
   * Multi-factor deterministic weakness detection combining:
   * - low mastery (< 65)
   * - recent failure ratio / streak
   * - high hints or mistakes per evidence
   * - low confidence on foundational/practiced skills
   * - prerequisite bottleneck impact on downstream skills
   */
  static async detectWeaknesses(
    studentId: string | Types.ObjectId,
    limit = 6
  ): Promise<WeaknessDTO[]> {
    const masteryProfile = await this.getStudentMasteryProfile(studentId);

    // Count how many skills depend on each skill as a prerequisite
    const dependentCounts = new Map<SkillId, number>();
    for (const s of SKILL_IDS) {
      for (const prereq of SKILL_TAXONOMY[s].prerequisites) {
        dependentCounts.set(prereq, (dependentCounts.get(prereq) || 0) + 1);
      }
    }

    const candidates: WeaknessDTO[] = [];

    for (const item of masteryProfile) {
      const recentWindow = item.recentPerformance.slice(-5);
      const recentFailures = recentWindow.filter((r) => r.outcome === 'NEGATIVE').length;
      const avgMistakes =
        item.evidenceCount > 0 ? item.totalMistakes / item.evidenceCount : 0;
      const avgHints =
        item.evidenceCount > 0 ? item.totalHintsUsed / item.evidenceCount : 0;
      const isFoundation = item.difficultyTier === 1;
      const bottleneckBonus = (dependentCounts.get(item.skillId) || 0) * 3;

      const isWeakScore = item.masteryScore < WEAKNESS_MASTERY_THRESHOLD && item.evidenceCount > 0;
      const hasRecentFailures = recentFailures >= 1;
      const hasHighAssistance = avgHints >= 1.2 || avgMistakes >= 1.2;
      const isUnassessedFoundation = item.evidenceCount === 0 && isFoundation;

      if (!isWeakScore && !hasRecentFailures && !hasHighAssistance && !isUnassessedFoundation) {
        continue;
      }

      // Compute composite weakness score (0..100)
      const scoreDeficit = Math.max(0, 75 - item.masteryScore) * 0.85;
      const failureSignal = recentFailures * 12;
      const mistakeHintSignal = Math.min(18, avgMistakes * 5 + avgHints * 4);
      const confidencePenalty =
        item.evidenceCount > 0 && item.confidence < 0.45 ? 8 : isUnassessedFoundation ? 12 : 0;

      const weaknessScore = clamp(
        1,
        100,
        Math.round(scoreDeficit + failureSignal + mistakeHintSignal + confidencePenalty + bottleneckBonus)
      );

      let reason = '';
      let childFriendlyReason = '';

      if (recentFailures >= 2 && recentWindow.length > 0) {
        reason = `Struggled in ${recentFailures} of last ${recentWindow.length} ${item.name.toLowerCase()} exercises`;
        childFriendlyReason = `Let's practice ${item.name} together so those moves feel easy!`;
      } else if (hasHighAssistance && item.evidenceCount > 0) {
        reason = `High mistakes/hint usage across ${item.evidenceCount} ${item.name.toLowerCase()} attempts`;
        childFriendlyReason = `You're getting close on ${item.name} — one more practice run will make it click!`;
      } else if (item.evidenceCount === 0) {
        reason = `Core foundational skill (${item.name}) has not been evaluated yet`;
        childFriendlyReason = `Great next area to explore: ${item.childFriendlyGoal}`;
      } else if (item.confidence < 0.4) {
        reason = `Mastery at ${item.masteryScore}% with low evidence confidence (${Math.round(item.confidence * 100)}%)`;
        childFriendlyReason = `A few more ${item.name.toLowerCase()} puzzles will boost your confidence!`;
      } else {
        reason = `${item.name} mastery is ${item.masteryScore}% (below target ${WEAKNESS_MASTERY_THRESHOLD}%)`;
        childFriendlyReason = `Your ${item.name.toLowerCase()} score has room to level up!`;
      }

      const severity: 'HIGH' | 'MEDIUM' | 'LOW' =
        item.masteryScore < 45 || recentFailures >= 2
          ? 'HIGH'
          : item.masteryScore < 65 || recentFailures >= 1
            ? 'MEDIUM'
            : 'LOW';

      candidates.push({
        skill: item.skillId,
        skillName: item.name,
        category: item.category,
        masteryScore: item.masteryScore,
        confidence: item.confidence,
        evidenceCount: item.evidenceCount,
        severity,
        weaknessScore,
        reason,
        childFriendlyReason,
      });
    }

    candidates.sort((a, b) => {
      if (b.weaknessScore !== a.weaknessScore) return b.weaknessScore - a.weaknessScore;
      if (a.masteryScore !== b.masteryScore) return a.masteryScore - b.masteryScore;
      return a.skill.localeCompare(b.skill);
    });

    return candidates.slice(0, limit);
  }
}
