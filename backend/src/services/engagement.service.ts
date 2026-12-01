import { Types } from 'mongoose';
import {
  EmotionReflection,
  Game,
  Lesson,
  Puzzle,
  PuzzleAttempt,
  StudentEngagementState,
  StudentLessonProgress,
  StudentProfile,
} from '../models';
import { EngagementState } from '../models/StudentEngagementState';
import {
  ReflectionActivityType,
  ReflectionEventTag,
  ReflectionMood,
} from '../models/EmotionReflection';
import { createHttpError } from './activity.service';
import {
  DISENGAGED_LOOKBACK_HOURS,
  EngagementPrediction,
  EngagementProvider,
  MAX_REFLECTION_WINDOW_HOURS,
  RuleBasedEngagementProvider,
} from './engagement.provider';

const MAX_RETAINED_ENGAGEMENT_ROWS = 60;
const DUPLICATE_REFLECTION_WINDOW_MS = 2 * 60 * 1000;

export function getEngagementStateLabel(state: EngagementState): string {
  switch (state) {
    case 'CONFIDENT':
      return 'Confident';
    case 'ENGAGED':
      return 'Engaged';
    case 'FOCUSED':
      return 'Focused';
    case 'STRUGGLING':
      return 'Needs Support';
    case 'FRUSTRATED':
      return 'High Challenge Load';
    case 'DISENGAGED':
      return 'Needs Fresh Variety';
    case 'NEUTRAL':
      return 'Steady';
    case 'UNKNOWN':
    default:
      return 'Exploring';
  }
}

export function getParentEngagementSignalLabel(state: EngagementState): string {
  switch (state) {
    case 'CONFIDENT':
      return 'Feeling Confident';
    case 'ENGAGED':
    case 'FOCUSED':
      return 'Steady & Focused';
    case 'STRUGGLING':
    case 'FRUSTRATED':
      return 'Needs More Support';
    case 'DISENGAGED':
      return 'Ready for Fresh Activities';
    case 'NEUTRAL':
    case 'UNKNOWN':
    default:
      return 'Building Momentum';
  }
}

export class EngagementService {
  private static provider: EngagementProvider = new RuleBasedEngagementProvider();

  /**
   * Swap in a custom EngagementProvider (e.g., future ML model provider) without
   * altering adaptive scoring or API routing layers.
   */
  static setProvider(customProvider: EngagementProvider): void {
    this.provider = customProvider;
  }

  static getProvider(): EngagementProvider {
    return this.provider;
  }

  /**
   * Estimate current student engagement/learning state using temporal decay and
   * multi-signal confidence estimation over non-biometric educational history.
   */
  static async estimateCurrentEngagement(
    studentId: string | Types.ObjectId,
    options?: {
      now?: Date;
      persist?: boolean;
      sessionId?: string;
    }
  ): Promise<{
    studentId: string;
    state: EngagementState;
    stateLabel: string;
    confidence: number;
    source: string;
    reason: string;
    childFriendlyMessage: string;
    teacherSuggestion: string;
    observedAt: string;
    expiresAt: string;
    supportingSignalsCount: number;
    conflictingSignalsCount: number;
    features: Record<string, number | string | boolean | null>;
  }> {
    const sidStr = studentId.toString();
    if (!Types.ObjectId.isValid(sidStr)) {
      throw createHttpError(400, 'Invalid student identifier');
    }

    const sid = new Types.ObjectId(sidStr);
    const student = await StudentProfile.findById(sid)
      .select('_id userId lastActiveDate')
      .lean();
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    const now = options?.now || new Date();
    const lookbackSince = new Date(
      now.getTime() - DISENGAGED_LOOKBACK_HOURS * 60 * 60 * 1000
    );
    const reflectionSince = new Date(
      now.getTime() - MAX_REFLECTION_WINDOW_HOURS * 60 * 60 * 1000
    );

    const [puzzleRows, lessonRows, gameRows, reflectionRows] = await Promise.all([
      PuzzleAttempt.find({
        studentId: sid,
        updatedAt: { $gte: lookbackSince, $lte: new Date(now.getTime() + 60000) },
      })
        .sort({ updatedAt: -1 })
        .limit(20)
        .populate('puzzleId', 'difficulty')
        .lean(),

      StudentLessonProgress.find({
        studentId: sid,
        updatedAt: { $gte: lookbackSince, $lte: new Date(now.getTime() + 60000) },
      })
        .sort({ updatedAt: -1 })
        .limit(15)
        .lean(),

      Game.find({
        $or: [{ whitePlayerId: student.userId }, { blackPlayerId: student.userId }],
        updatedAt: { $gte: lookbackSince, $lte: new Date(now.getTime() + 60000) },
      })
        .sort({ updatedAt: -1 })
        .limit(15)
        .lean(),

      EmotionReflection.find({
        studentId: sid,
        createdAt: { $gte: reflectionSince, $lte: new Date(now.getTime() + 60000) },
      })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
    ]);

    const prediction: EngagementPrediction = await this.provider.predict({
      studentId: sidStr,
      now,
      puzzles: puzzleRows.map((p) => {
        const puzzleMeta = p.puzzleId as unknown as { difficulty?: number } | null;
        return {
          puzzleId:
            p.puzzleId instanceof Types.ObjectId
              ? p.puzzleId.toString()
              : String((puzzleMeta as { _id?: Types.ObjectId } | null)?._id || p.puzzleId),
          solved: p.solved,
          mistakes: p.mistakes,
          hintsUsed: p.hintsUsed,
          attemptsCount: p.attemptsCount,
          difficulty: puzzleMeta?.difficulty || 700,
          status: p.status,
          timestamp: p.completedAt || p.updatedAt || p.createdAt,
        };
      }),
      lessons: lessonRows.map((l) => ({
        lessonId: l.lessonId.toString(),
        status: l.status,
        isCompleted: l.isCompleted,
        currentStep: l.currentStep,
        timestamp: l.completedAt || l.updatedAt || l.createdAt,
      })),
      games: gameRows
        .filter((g) => g.result !== 'IN_PROGRESS')
        .map((g) => {
          const isWhite = g.whitePlayerId?.toString() === student.userId.toString();
          let outcome: 'WIN' | 'DRAW' | 'LOSS' = 'DRAW';
          if (g.result === 'WHITE_WON') outcome = isWhite ? 'WIN' : 'LOSS';
          else if (g.result === 'BLACK_WON') outcome = isWhite ? 'LOSS' : 'WIN';
          return {
            gameId: g._id.toString(),
            outcome,
            terminationReason: g.terminationReason,
            moveCount: g.moves.length,
            timestamp: g.completedAt || g.updatedAt || g.createdAt,
          };
        }),
      reflections: reflectionRows.map((r) => ({
        mood: r.mood,
        activityType: r.activityType || 'GENERAL',
        timestamp: r.createdAt,
        expiresAt: new Date(
          r.createdAt.getTime() + MAX_REFLECTION_WINDOW_HOURS * 60 * 60 * 1000
        ),
      })),
      lastActivityAt: student.lastActiveDate || null,
    });

    const expiresAt = new Date(
      now.getTime() + prediction.validMinutes * 60 * 1000
    );

    if (options?.persist !== false && prediction.state !== 'UNKNOWN') {
      await this.recordStateSnapshotIfChanged({
        studentId: sid,
        prediction,
        observedAt: now,
        expiresAt,
        sessionId: options?.sessionId || 'adaptive-eval',
      });
    }

    return {
      studentId: sidStr,
      state: prediction.state,
      stateLabel: getEngagementStateLabel(prediction.state),
      confidence: prediction.confidence,
      source: prediction.source,
      reason: prediction.reason,
      childFriendlyMessage: prediction.childFriendlyMessage,
      teacherSuggestion: prediction.teacherSuggestion,
      observedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      supportingSignalsCount: prediction.supportingSignalsCount,
      conflictingSignalsCount: prediction.conflictingSignalsCount,
      features: prediction.features,
    };
  }

  private static async recordStateSnapshotIfChanged(input: {
    studentId: Types.ObjectId;
    prediction: EngagementPrediction;
    observedAt: Date;
    expiresAt: Date;
    sessionId: string;
  }): Promise<void> {
    const latest = await StudentEngagementState.findOne({ studentId: input.studentId })
      .sort({ observedAt: -1 })
      .lean();

    const sameStateRecently =
      latest &&
      latest.state === input.prediction.state &&
      Math.abs(latest.confidence - input.prediction.confidence) < 0.08 &&
      input.observedAt.getTime() - new Date(latest.observedAt).getTime() <
        15 * 60 * 1000;

    if (sameStateRecently) {
      return;
    }

    await StudentEngagementState.create({
      studentId: input.studentId,
      state: input.prediction.state,
      confidence: input.prediction.confidence,
      source: input.prediction.source,
      observedAt: input.observedAt,
      sessionId: input.sessionId,
      expiresAt: input.expiresAt,
      reason: input.prediction.reason,
      features: input.prediction.features,
    });

    // Enforce bounded per-student history window
    const excessRows = await StudentEngagementState.find({
      studentId: input.studentId,
    })
      .sort({ observedAt: -1 })
      .skip(MAX_RETAINED_ENGAGEMENT_ROWS)
      .select('_id')
      .lean();

    if (excessRows.length > 0) {
      await StudentEngagementState.deleteMany({
        _id: { $in: excessRows.map((r) => r._id) },
      });
    }
  }

  /**
   * Process optional voluntary self-reflection check-in safely without
   * judgment, XP penalty, or client-supplied confidence overrides.
   */
  static async submitReflection(
    studentUserId: string,
    input: {
      mood: ReflectionMood;
      activityType?: ReflectionActivityType;
      gameId?: string | null;
      lessonId?: string | null;
      puzzleId?: string | null;
      eventTag?: ReflectionEventTag;
      didWell?: string;
      lessonLearned?: string;
      nextGoal?: string;
      sessionId?: string;
    }
  ) {
    const student = await StudentProfile.findOne({
      userId: new Types.ObjectId(studentUserId),
    });
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    // Validate optional linked context IDs when provided
    const gameObjId = input.gameId ? new Types.ObjectId(input.gameId) : null;
    const lessonObjId = input.lessonId ? new Types.ObjectId(input.lessonId) : null;
    const puzzleObjId = input.puzzleId ? new Types.ObjectId(input.puzzleId) : null;

    if (gameObjId) {
      const exists = await Game.exists({ _id: gameObjId });
      if (!exists) throw createHttpError(404, 'Referenced game not found');
    }
    if (lessonObjId) {
      const exists = await Lesson.exists({ _id: lessonObjId });
      if (!exists) throw createHttpError(404, 'Referenced lesson not found');
    }
    if (puzzleObjId) {
      const exists = await Puzzle.exists({ _id: puzzleObjId });
      if (!exists) throw createHttpError(404, 'Referenced puzzle not found');
    }

    const activityType: ReflectionActivityType = input.activityType || 'GENERAL';
    const duplicateCutoff = new Date(Date.now() - DUPLICATE_REFLECTION_WINDOW_MS);

    const existingDup = await EmotionReflection.findOne({
      studentId: student._id,
      activityType,
      mood: input.mood,
      gameId: gameObjId,
      lessonId: lessonObjId,
      puzzleId: puzzleObjId,
      createdAt: { $gte: duplicateCutoff },
    }).lean();

    if (existingDup) {
      const currentEngagement = await this.estimateCurrentEngagement(student._id, {
        persist: false,
      });
      return {
        duplicatePrevented: true,
        reflection: {
          id: existingDup._id.toString(),
          mood: existingDup.mood,
          activityType: existingDup.activityType,
          createdAt: existingDup.createdAt.toISOString(),
        },
        engagement: currentEngagement,
      };
    }

    const reflection = await EmotionReflection.create({
      studentId: student._id,
      activityType,
      gameId: gameObjId,
      lessonId: lessonObjId,
      puzzleId: puzzleObjId,
      mood: input.mood,
      eventTag: input.eventTag || 'STAYED_CALM',
      didWell: input.didWell || '',
      lessonLearned: input.lessonLearned || '',
      nextGoal: input.nextGoal || '',
    });

    const currentEngagement = await this.estimateCurrentEngagement(student._id, {
      persist: true,
      sessionId: input.sessionId || `reflection-${activityType.toLowerCase()}`,
    });

    return {
      duplicatePrevented: false,
      reflection: {
        id: reflection._id.toString(),
        mood: reflection.mood,
        activityType: reflection.activityType,
        createdAt: reflection.createdAt.toISOString(),
      },
      engagement: currentEngagement,
    };
  }

  /**
   * Return bounded engagement history, state frequency, and trend for a student.
   */
  static async getEngagementHistory(
    studentId: string | Types.ObjectId,
    limit = 20
  ) {
    const sid = new Types.ObjectId(studentId.toString());
    const safeLimit = Math.min(Math.max(1, limit), 40);

    const [current, states, reflections] = await Promise.all([
      this.estimateCurrentEngagement(sid, { persist: false }),
      StudentEngagementState.find({ studentId: sid })
        .sort({ observedAt: -1 })
        .limit(safeLimit)
        .lean(),
      EmotionReflection.find({ studentId: sid })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
    ]);

    const stateFrequency: Record<string, number> = {};
    for (const st of states) {
      stateFrequency[st.state] = (stateFrequency[st.state] || 0) + 1;
    }

    const trend = this.computeTrend(states, current.state);

    return {
      current,
      trend,
      stateFrequency,
      history: states.map((s) => ({
        id: s._id.toString(),
        state: s.state,
        stateLabel: getEngagementStateLabel(s.state),
        confidence: s.confidence,
        source: s.source,
        observedAt: s.observedAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isExpired: Date.now() > new Date(s.expiresAt).getTime(),
        reason: s.reason,
      })),
      recentReflections: reflections.map((r) => ({
        id: r._id.toString(),
        mood: r.mood,
        activityType: r.activityType || 'GENERAL',
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  private static computeTrend(
    states: Array<{ state: EngagementState }>,
    currentState: EngagementState
  ): 'IMPROVING' | 'STEADY' | 'NEEDS_SUPPORT' {
    const supportStates = new Set<EngagementState>(['STRUGGLING', 'FRUSTRATED', 'DISENGAGED']);
    const positiveStates = new Set<EngagementState>(['ENGAGED', 'FOCUSED', 'CONFIDENT']);

    if (states.length >= 2) {
      const prev = states[1].state;
      if (supportStates.has(prev) && positiveStates.has(currentState)) {
        return 'IMPROVING';
      }
    }
    if (supportStates.has(currentState)) {
      return 'NEEDS_SUPPORT';
    }
    return 'STEADY';
  }

  /**
   * Role-safe projection for Teacher & Parent portals via ActivityService.
   */
  static async getRoleEngagementSummary(studentId: string | Types.ObjectId) {
    const historyData = await this.getEngagementHistory(studentId, 10);
    const cur = historyData.current;

    return {
      teacherView: {
        state: cur.state,
        stateLabel: cur.stateLabel,
        confidence: cur.confidence,
        source: cur.source,
        trend: historyData.trend,
        reason: cur.reason,
        suggestedResponse: cur.teacherSuggestion,
        observedAt: cur.observedAt,
        disclaimer:
          'Estimated learning-state signal for instructional support only; not a medical or psychological assessment.',
      },
      parentView: {
        learningSignalLabel: getParentEngagementSignalLabel(cur.state),
        isSupportRecommended:
          cur.state === 'STRUGGLING' ||
          cur.state === 'FRUSTRATED' ||
          cur.state === 'DISENGAGED',
        recommendedSupport: cur.teacherSuggestion,
      },
    };
  }
}
