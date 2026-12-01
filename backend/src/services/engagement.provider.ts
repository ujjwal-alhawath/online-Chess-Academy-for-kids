import { EngagementSource, EngagementState } from '../models/StudentEngagementState';
import { ReflectionMood } from '../models/EmotionReflection';

/**
 * Pure non-clinical input vector passed to any EngagementProvider
 * (rule-based baseline today; optional ML provider in future phases).
 */
export interface BehavioralPuzzleSignal {
  puzzleId: string;
  solved: boolean;
  mistakes: number;
  hintsUsed: number;
  attemptsCount: number;
  difficulty: number;
  status: string;
  timestamp: Date;
}

export interface BehavioralLessonSignal {
  lessonId: string;
  status: string;
  isCompleted: boolean;
  currentStep: number;
  timestamp: Date;
}

export interface BehavioralGameSignal {
  gameId: string;
  outcome: 'WIN' | 'DRAW' | 'LOSS';
  terminationReason: string | null;
  moveCount: number;
  timestamp: Date;
}

export interface VoluntaryReflectionSignal {
  mood: ReflectionMood;
  activityType: string;
  timestamp: Date;
  expiresAt: Date;
}

export interface EngagementInput {
  studentId: string;
  now: Date;
  puzzles: BehavioralPuzzleSignal[];
  lessons: BehavioralLessonSignal[];
  games: BehavioralGameSignal[];
  reflections: VoluntaryReflectionSignal[];
  lastActivityAt: Date | null;
}

export interface EngagementPrediction {
  state: EngagementState;
  confidence: number;
  source: EngagementSource;
  reason: string;
  childFriendlyMessage: string;
  teacherSuggestion: string;
  validMinutes: number;
  supportingSignalsCount: number;
  conflictingSignalsCount: number;
  features: Record<string, number | string | boolean | null>;
}

export interface EngagementProvider {
  readonly providerName: string;
  predict(input: EngagementInput): Promise<EngagementPrediction>;
}

export const REFLECTION_HALF_LIFE_HOURS = 4;
export const BEHAVIOR_HALF_LIFE_HOURS = 6;
export const MAX_REFLECTION_WINDOW_HOURS = 12;
export const MAX_BEHAVIOR_WINDOW_HOURS = 24;
export const DISENGAGED_LOOKBACK_HOURS = 48;

function clamp(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Exponential temporal decay:
 * weight(ageHours) = 0.5 ^ (ageHours / halfLifeHours), zero outside validity window.
 */
export function computeTemporalDecay(
  eventTime: Date,
  now: Date,
  halfLifeHours: number,
  maxWindowHours: number
): number {
  const ageMs = now.getTime() - new Date(eventTime).getTime();
  if (ageMs < 0) return 1.0;
  const ageHours = ageMs / (60 * 60 * 1000);
  if (ageHours > maxWindowHours) return 0;
  return Number(Math.pow(0.5, ageHours / halfLifeHours).toFixed(4));
}

export function mapReflectionMoodToState(mood: ReflectionMood): EngagementState {
  switch (mood) {
    case 'FRUSTRATED':
      return 'FRUSTRATED';
    case 'DIFFICULT':
    case 'NERVOUS':
    case 'DISAPPOINTED':
      return 'STRUGGLING';
    case 'CONFIDENT':
      return 'CONFIDENT';
    case 'GOOD':
    case 'HAPPY':
      return 'ENGAGED';
    case 'OKAY':
    default:
      return 'FOCUSED';
  }
}

/**
 * Explainable, deterministic baseline engagement estimator.
 * Treats all outputs strictly as temporary learning signals, never clinical facts.
 */
export class RuleBasedEngagementProvider implements EngagementProvider {
  readonly providerName = 'RuleBasedEngagementProvider-v1';

  async predict(input: EngagementInput): Promise<EngagementPrediction> {
    const now = input.now;

    const votes: Record<EngagementState, number> = {
      ENGAGED: 0,
      FOCUSED: 0,
      STRUGGLING: 0,
      FRUSTRATED: 0,
      DISENGAGED: 0,
      CONFIDENT: 0,
      NEUTRAL: 0,
      UNKNOWN: 0,
    };

    const signalCounts: Record<EngagementState, number> = {
      ENGAGED: 0,
      FOCUSED: 0,
      STRUGGLING: 0,
      FRUSTRATED: 0,
      DISENGAGED: 0,
      CONFIDENT: 0,
      NEUTRAL: 0,
      UNKNOWN: 0,
    };

    const sourcesForState: Record<EngagementState, Set<EngagementSource>> = {
      ENGAGED: new Set(),
      FOCUSED: new Set(),
      STRUGGLING: new Set(),
      FRUSTRATED: new Set(),
      DISENGAGED: new Set(),
      CONFIDENT: new Set(),
      NEUTRAL: new Set(),
      UNKNOWN: new Set(),
    };

    const decaySamples: Record<EngagementState, number[]> = {
      ENGAGED: [],
      FOCUSED: [],
      STRUGGLING: [],
      FRUSTRATED: [],
      DISENGAGED: [],
      CONFIDENT: [],
      NEUTRAL: [],
      UNKNOWN: [],
    };

    const castVote = (
      state: EngagementState,
      weight: number,
      source: EngagementSource,
      decayWeight: number
    ) => {
      if (weight <= 0 || decayWeight <= 0) return;
      votes[state] += weight * decayWeight;
      signalCounts[state] += 1;
      sourcesForState[state].add(source);
      decaySamples[state].push(decayWeight);
    };

    // 1. Evaluate Voluntary Reflections (within 12h window + expiresAt check)
    let activeReflections = 0;
    let latestMood: string | null = null;
    for (const ref of input.reflections) {
      if (now.getTime() > new Date(ref.expiresAt).getTime()) continue;
      const w = computeTemporalDecay(
        ref.timestamp,
        now,
        REFLECTION_HALF_LIFE_HOURS,
        MAX_REFLECTION_WINDOW_HOURS
      );
      if (w <= 0) continue;

      activeReflections += 1;
      if (!latestMood) latestMood = ref.mood;
      const mapped = mapReflectionMoodToState(ref.mood);
      castVote(mapped, 0.9, 'SELF_REFLECTION', w);
    }

    // 2. Evaluate Behavioral Puzzle Signals (within 24h)
    let puzzleFails = 0;
    let puzzleTotalMistakes = 0;
    let puzzleTotalHints = 0;
    let puzzleCleanHardSolves = 0;
    let puzzleSolves = 0;
    let puzzleAbandons = 0;

    for (const p of input.puzzles) {
      const w = computeTemporalDecay(
        p.timestamp,
        now,
        BEHAVIOR_HALF_LIFE_HOURS,
        MAX_BEHAVIOR_WINDOW_HOURS
      );
      if (w <= 0) continue;

      const ageMins = (now.getTime() - new Date(p.timestamp).getTime()) / 60000;
      const isAbandonedInProgress =
        p.status === 'IN_PROGRESS' && !p.solved && ageMins >= 20;

      if (isAbandonedInProgress || p.status === 'ABANDONED') {
        puzzleAbandons += 1;
        castVote('DISENGAGED', 0.65, 'PUZZLE_BEHAVIOR', w);
        continue;
      }

      puzzleTotalMistakes += p.mistakes;
      puzzleTotalHints += p.hintsUsed;

      if (!p.solved || p.status === 'FAILED') {
        puzzleFails += 1;
        if (p.mistakes >= 3 || p.hintsUsed >= 2) {
          castVote('FRUSTRATED', 0.55, 'PUZZLE_BEHAVIOR', w);
          castVote('STRUGGLING', 0.7, 'PUZZLE_BEHAVIOR', w);
        } else {
          castVote('STRUGGLING', 0.65, 'PUZZLE_BEHAVIOR', w);
        }
      } else {
        puzzleSolves += 1;
        if (p.mistakes === 0 && p.hintsUsed === 0 && p.difficulty >= 850) {
          puzzleCleanHardSolves += 1;
          castVote('CONFIDENT', 0.75, 'PUZZLE_BEHAVIOR', w);
          castVote('FOCUSED', 0.35, 'PUZZLE_BEHAVIOR', w);
        } else if (p.mistakes >= 2 || p.hintsUsed >= 2) {
          castVote('STRUGGLING', 0.45, 'PUZZLE_BEHAVIOR', w);
          castVote('ENGAGED', 0.25, 'PUZZLE_BEHAVIOR', w);
        } else {
          castVote('FOCUSED', 0.6, 'PUZZLE_BEHAVIOR', w);
          castVote('ENGAGED', 0.5, 'PUZZLE_BEHAVIOR', w);
        }
      }
    }

    // Repeated puzzle failure escalation across multi-puzzle struggle
    if (puzzleFails >= 2) {
      castVote('STRUGGLING', 0.75, 'PUZZLE_BEHAVIOR', 0.9);
      if (puzzleTotalHints >= 3 || puzzleTotalMistakes >= 4) {
        castVote('FRUSTRATED', 0.7, 'PUZZLE_BEHAVIOR', 0.85);
      }
    }

    // 3. Evaluate Lesson Behavioral Signals
    let completedLessonsRecent = 0;
    let stalledLessonsRecent = 0;
    for (const l of input.lessons) {
      const w = computeTemporalDecay(
        l.timestamp,
        now,
        BEHAVIOR_HALF_LIFE_HOURS,
        DISENGAGED_LOOKBACK_HOURS
      );
      if (w <= 0) continue;

      const ageMins = (now.getTime() - new Date(l.timestamp).getTime()) / 60000;
      if (l.isCompleted) {
        completedLessonsRecent += 1;
        castVote('ENGAGED', 0.6, 'LESSON_BEHAVIOR', w);
      } else if (l.status === 'IN_PROGRESS' && ageMins >= 45) {
        stalledLessonsRecent += 1;
        castVote('DISENGAGED', 0.6, 'LESSON_BEHAVIOR', w);
      }
    }

    // 4. Evaluate Game Behavioral Signals (within 24h)
    let abandonedGames = 0;
    let lossesOrResigns = 0;
    let winsRecent = 0;
    for (const g of input.games) {
      const w = computeTemporalDecay(
        g.timestamp,
        now,
        BEHAVIOR_HALF_LIFE_HOURS,
        MAX_BEHAVIOR_WINDOW_HOURS
      );
      if (w <= 0) continue;

      if (g.terminationReason === 'ABANDONED') {
        abandonedGames += 1;
        castVote('DISENGAGED', 0.8, 'GAME_BEHAVIOR', w);
      } else if (g.outcome === 'WIN') {
        winsRecent += 1;
        castVote('CONFIDENT', 0.5, 'GAME_BEHAVIOR', w);
        castVote('ENGAGED', 0.45, 'GAME_BEHAVIOR', w);
      } else if (g.outcome === 'LOSS') {
        lossesOrResigns += 1;
        if (g.terminationReason === 'RESIGNATION' && g.moveCount < 14) {
          castVote('FRUSTRATED', 0.5, 'GAME_BEHAVIOR', w);
        } else {
          castVote('STRUGGLING', 0.35, 'GAME_BEHAVIOR', w);
        }
      } else {
        castVote('FOCUSED', 0.4, 'GAME_BEHAVIOR', w);
      }
    }

    // 5. Evaluate Prolonged Inactivity Signal
    if (input.lastActivityAt) {
      const inactiveDays =
        (now.getTime() - new Date(input.lastActivityAt).getTime()) / (24 * 60 * 60 * 1000);
      if (inactiveDays >= 5) {
        castVote('DISENGAGED', 0.7, 'LESSON_BEHAVIOR', 0.75);
      }
    }

    // Determine winning state (excluding NEUTRAL / UNKNOWN unless nothing present)
    const candidateStates: EngagementState[] = [
      'FRUSTRATED',
      'STRUGGLING',
      'DISENGAGED',
      'CONFIDENT',
      'ENGAGED',
      'FOCUSED',
    ];

    let topState: EngagementState = 'UNKNOWN';
    let topVote = 0;

    for (const st of candidateStates) {
      if (votes[st] > topVote) {
        topVote = votes[st];
        topState = st;
      }
    }

    if (topVote < 0.15) {
      return {
        state: input.puzzles.length + input.lessons.length + input.games.length > 0 ? 'NEUTRAL' : 'UNKNOWN',
        confidence: 0,
        source: 'PUZZLE_BEHAVIOR',
        reason: 'Insufficient recent engagement evidence inside the active decay window.',
        childFriendlyMessage: 'Ready whenever you want to explore a chess challenge!',
        teacherSuggestion: 'Standard curriculum progression; monitor initial exercises.',
        validMinutes: 240,
        supportingSignalsCount: 0,
        conflictingSignalsCount: 0,
        features: {
          activeReflections,
          puzzleFails,
          puzzleSolves,
          puzzleAbandons,
          completedLessonsRecent,
          abandonedGames,
        },
      };
    }

    const supportingSignalsCount = signalCounts[topState];
    const positiveGroup = new Set<EngagementState>(['CONFIDENT', 'ENGAGED', 'FOCUSED']);
    const topIsPositive = positiveGroup.has(topState);

    let conflictingSignalsCount = 0;
    let sameValenceOtherWeight = 0;
    let oppositeValenceWeight = 0;

    for (const st of candidateStates) {
      if (st === topState) continue;
      if (positiveGroup.has(st) === topIsPositive) {
        sameValenceOtherWeight += votes[st];
      } else {
        conflictingSignalsCount += signalCounts[st];
        oppositeValenceWeight += votes[st];
      }
    }

    const avgFreshness =
      decaySamples[topState].reduce((s, v) => s + v, 0) /
      Math.max(1, decaySamples[topState].length);
    const effectiveSupportWeight = topVote + 0.35 * sameValenceOtherWeight;
    const baseStrength = effectiveSupportWeight / (effectiveSupportWeight + 1.8);
    const agreementRatio =
      effectiveSupportWeight / (effectiveSupportWeight + oppositeValenceWeight + 0.01);
    const singleSignalCap =
      sourcesForState[topState].size <= 1 && supportingSignalsCount <= 1 ? 0.45 : 1.0;

    const confidence = clamp(
      0.05,
      0.95,
      Number(
        (
          baseStrength *
          (0.5 + 0.5 * agreementRatio) *
          avgFreshness *
          singleSignalCap
        ).toFixed(2)
      )
    );

    const dominantSource = Array.from(sourcesForState[topState])[0] || 'PUZZLE_BEHAVIOR';

    const { reason, childFriendlyMessage, teacherSuggestion, validMinutes } =
      this.buildExplanations(topState, {
        puzzleFails,
        puzzleTotalMistakes,
        puzzleTotalHints,
        puzzleCleanHardSolves,
        puzzleSolves,
        puzzleAbandons,
        stalledLessonsRecent,
        completedLessonsRecent,
        abandonedGames,
        lossesOrResigns,
        winsRecent,
        activeReflections,
        latestMood,
      });

    return {
      state: topState,
      confidence,
      source: dominantSource,
      reason,
      childFriendlyMessage,
      teacherSuggestion,
      validMinutes,
      supportingSignalsCount,
      conflictingSignalsCount,
      features: {
        activeReflections,
        latestMood,
        puzzleFails,
        puzzleSolves,
        puzzleTotalMistakes,
        puzzleTotalHints,
        puzzleCleanHardSolves,
        puzzleAbandons,
        completedLessonsRecent,
        stalledLessonsRecent,
        abandonedGames,
        winsRecent,
        lossesOrResigns,
      },
    };
  }

  private buildExplanations(
    state: EngagementState,
    ctx: {
      puzzleFails: number;
      puzzleTotalMistakes: number;
      puzzleTotalHints: number;
      puzzleCleanHardSolves: number;
      puzzleSolves: number;
      puzzleAbandons: number;
      stalledLessonsRecent: number;
      completedLessonsRecent: number;
      abandonedGames: number;
      lossesOrResigns: number;
      winsRecent: number;
      activeReflections: number;
      latestMood: string | null;
    }
  ): {
    reason: string;
    childFriendlyMessage: string;
    teacherSuggestion: string;
    validMinutes: number;
  } {
    switch (state) {
      case 'FRUSTRATED':
        return {
          reason:
            ctx.latestMood === 'FRUSTRATED'
              ? 'Estimated learning signal: student reflection plus recent mistakes/hints suggest high challenge load.'
              : `Estimated learning signal: ${ctx.puzzleTotalMistakes} mistakes and ${ctx.puzzleTotalHints} hints across recent attempts suggest high friction.`,
          childFriendlyMessage:
            'Tough puzzles happen to every Grandmaster! Let’s pick a fun, steady step next.',
          teacherSuggestion:
            'Suggest an achievable reinforcement puzzle or brief review lesson to rebuild momentum.',
          validMinutes: 240,
        };
      case 'STRUGGLING':
        return {
          reason: `Estimated learning signal: recent attempts show ${ctx.puzzleFails} struggled puzzle(s), ${ctx.puzzleTotalMistakes} mistake(s), and ${ctx.puzzleTotalHints} hint(s).`,
          childFriendlyMessage:
            'You are putting in great effort — let’s practice this pattern with helpful steps.',
          teacherSuggestion:
            'Review prerequisite fundamentals before introducing higher-difficulty tactics.',
          validMinutes: 300,
        };
      case 'DISENGAGED':
        return {
          reason: `Estimated learning signal: recent pattern shows ${ctx.puzzleAbandons + ctx.abandonedGames + ctx.stalledLessonsRecent} incomplete or abandoned session(s).`,
          childFriendlyMessage:
            'Ready for a fresh angle? Let’s mix things up with a short new activity.',
          teacherSuggestion:
            'Vary activity format (short tactical puzzle or interactive board) rather than repeating the same drill.',
          validMinutes: 360,
        };
      case 'CONFIDENT':
        return {
          reason: `Estimated learning signal: ${ctx.puzzleCleanHardSolves} clean higher-difficulty solve(s) and steady results indicate strong confidence.`,
          childFriendlyMessage:
            'Awesome focus! You are ready for an exciting next challenge.',
          teacherSuggestion:
            'Gradually introduce next-tier challenges where skill mastery supports progression.',
          validMinutes: 360,
        };
      case 'ENGAGED':
      case 'FOCUSED':
        return {
          reason: `Estimated learning signal: ${ctx.puzzleSolves + ctx.completedLessonsRecent} consistent completion(s) show steady focus.`,
          childFriendlyMessage:
            'Great rhythm! Keep exploring step by step.',
          teacherSuggestion:
            'Continue normal curriculum progression and personalized skill focus.',
          validMinutes: 360,
        };
      default:
        return {
          reason: 'No strong temporary learning-state shift detected.',
          childFriendlyMessage: 'Ready to learn chess at your own pace!',
          teacherSuggestion: 'Standard guided progression.',
          validMinutes: 240,
        };
    }
  }
}
