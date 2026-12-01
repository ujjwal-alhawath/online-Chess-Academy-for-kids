import { Types } from 'mongoose';
import {
  Lesson,
  MasteryEvidence,
  Puzzle,
  PuzzleAttempt,
  StudentLessonProgress,
  StudentProfile,
  TeacherAssignment,
  TeacherClass,
} from '../models';
import { LessonDifficulty } from '../models/Lesson';
import {
  getLessonSkills,
  getPuzzleSkills,
  PREREQUISITE_MASTERY_THRESHOLD,
  SKILL_IDS,
  SKILL_TAXONOMY,
  SkillId,
} from '../config/skills';
import { createHttpError } from './activity.service';
import {
  MasteryService,
  StudentSkillMasteryDTO,
  WeaknessDTO,
} from './mastery.service';

export const RECOMMENDATION_FORMULA_VERSION = '1.0.0-explainable';
const REVIEW_STALE_DAYS = 14;
const EXCESSIVE_ATTEMPT_WINDOW_MS = 2 * 60 * 60 * 1000;
const MAX_RECENT_UNSOLVED_ATTEMPTS = 3;

function clamp(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, value));
}

function lessonDifficultyToNumeric(diff: LessonDifficulty): number {
  if (diff === 'ADVANCED') return 1150;
  if (diff === 'INTERMEDIATE') return 850;
  return 600;
}

function numericToTierLabel(rating: number): 'Beginner' | 'Intermediate' | 'Advanced' {
  if (rating >= 1000) return 'Advanced';
  if (rating >= 725) return 'Intermediate';
  return 'Beginner';
}

export interface DifficultyAdaptationState {
  mode: 'EASE_DOWN' | 'STEADY' | 'STEP_UP';
  targetDifficulty: number;
  targetDifficultyLabel: 'Beginner' | 'Intermediate' | 'Advanced';
  preferredLessonDifficulty: LessonDifficulty;
  reason: string;
}

export interface RecommendationScoreBreakdown {
  weaknessRelevance: number; // 0..35
  skillRelevance: number; // 0..15
  difficultyFit: number; // 0..20
  prerequisiteReadiness: number; // 0..10
  recentPerformanceAlign: number; // 0..10 (+teacher boost capped cleanly)
  freshnessAndReview: number; // 0..10
}

export interface RecommendationItemDTO {
  type: 'LESSON' | 'PUZZLE';
  contentId: string;
  title: string;
  description: string;
  skill: SkillId;
  skillName: string;
  skills: SkillId[];
  difficulty: number;
  difficultyLabel: string;
  reason: string;
  childFriendlyReason: string;
  score: number;
  isReview: boolean;
  isTeacherAssigned: boolean;
  masteryScore: number;
  actionHref: string;
  scoreBreakdown: RecommendationScoreBreakdown;
}

export interface PersonalizedPathStepDTO {
  stepNumber: number;
  stage: 'LEARN' | 'PRACTICE' | 'CHALLENGE' | 'REVIEW' | 'NEXT_SKILL';
  type: 'LESSON' | 'PUZZLE' | 'SKILL_GOAL';
  contentId: string | null;
  title: string;
  skill: SkillId;
  skillName: string;
  difficultyLabel: string;
  status: 'COMPLETED' | 'CURRENT' | 'UPCOMING' | 'LOCKED_PREREQUISITE';
  reason: string;
  actionHref: string | null;
}

export class RecommendationService {
  /**
   * Determine adapted difficulty target from recent evidence outcome streak,
   * top skill weakness, and student chess rating without abrupt jumps.
   */
  static adaptDifficulty(
    studentRating: number,
    weaknesses: WeaknessDTO[],
    recentEvidence: Array<{ outcome: string; sourceType: string }>
  ): DifficultyAdaptationState {
    const baseRating = clamp(500, 1600, studentRating || 750);
    const tacticalEvidence = recentEvidence
      .filter((e) => e.sourceType === 'PUZZLE_ATTEMPT' || e.sourceType === 'LESSON_PROGRESS')
      .slice(0, 5);

    let negativeCount = 0;
    let positiveStreak = 0;

    for (const item of tacticalEvidence) {
      if (item.outcome === 'NEGATIVE') negativeCount += 1;
    }
    for (const item of tacticalEvidence) {
      if (item.outcome === 'POSITIVE') positiveStreak += 1;
      else break;
    }

    const evaluatedWeakness = weaknesses.find((w) => w.evidenceCount > 0);
    const hasSevereWeakness = Boolean(
      evaluatedWeakness && evaluatedWeakness.masteryScore < 45
    );

    if (negativeCount >= 2 || hasSevereWeakness) {
      const target = clamp(450, 850, baseRating - 180);
      return {
        mode: 'EASE_DOWN',
        targetDifficulty: target,
        targetDifficultyLabel: numericToTierLabel(target),
        preferredLessonDifficulty: 'BEGINNER',
        reason: 'Easing difficulty temporarily to reinforce core patterns after recent mistakes.',
      };
    }

    if (
      positiveStreak >= 3 &&
      (!evaluatedWeakness || evaluatedWeakness.masteryScore >= 55)
    ) {
      const target = clamp(750, 1550, baseRating + 150);
      return {
        mode: 'STEP_UP',
        targetDifficulty: target,
        targetDifficultyLabel: numericToTierLabel(target),
        preferredLessonDifficulty: target >= 1000 ? 'ADVANCED' : 'INTERMEDIATE',
        reason: 'Increasing challenge gradually following consistent clean solves.',
      };
    }

    const steadyTarget = clamp(550, 1100, baseRating);
    return {
      mode: 'STEADY',
      targetDifficulty: steadyTarget,
      targetDifficultyLabel: numericToTierLabel(steadyTarget),
      preferredLessonDifficulty: steadyTarget >= 850 ? 'INTERMEDIATE' : 'BEGINNER',
      reason: 'Matching your current rating with balanced practice.',
    };
  }

  /**
   * Check whether a candidate's prerequisites are satisfied given current mastery.
   * Rejects tier-3 / explicitly prerequisite-gated content before basics are demonstrated.
   */
  private static checkPrerequisites(
    primarySkill: SkillId,
    explicitPrereqs: SkillId[] | undefined,
    masteryMap: Map<SkillId, StudentSkillMasteryDTO>
  ): { satisfied: boolean; missingSkill?: SkillId; missingName?: string } {
    const requiredPrereqs = new Set<SkillId>(explicitPrereqs || []);
    const primaryDef = SKILL_TAXONOMY[primarySkill];

    // Tier-3 advanced skills enforce explicit mastery of their taxonomy prerequisites
    if (primaryDef.difficultyTier >= 3) {
      for (const p of primaryDef.prerequisites) {
        requiredPrereqs.add(p);
      }
    }

    for (const prereqId of requiredPrereqs) {
      const row = masteryMap.get(prereqId);
      const score = row?.masteryScore ?? 50;
      const evidence = row?.evidenceCount ?? 0;
      if (evidence === 0 || score < PREREQUISITE_MASTERY_THRESHOLD) {
        return {
          satisfied: false,
          missingSkill: prereqId,
          missingName: SKILL_TAXONOMY[prereqId].name,
        };
      }
    }

    // Tier-2 skills also pause if student already attempted prerequisite and struggled below threshold
    if (primaryDef.difficultyTier === 2) {
      for (const prereqId of primaryDef.prerequisites) {
        const row = masteryMap.get(prereqId);
        if (row && row.evidenceCount > 0 && row.masteryScore < PREREQUISITE_MASTERY_THRESHOLD) {
          return {
            satisfied: false,
            missingSkill: prereqId,
            missingName: SKILL_TAXONOMY[prereqId].name,
          };
        }
      }
    }

    return { satisfied: true };
  }

  /**
   * Determine if previously completed content warrants spaced practice or remediation review.
   */
  private static shouldReviewCompletedSkill(
    skills: SkillId[],
    masteryMap: Map<SkillId, StudentSkillMasteryDTO>,
    weaknessIds: Set<SkillId>,
    now: Date
  ): boolean {
    const staleThresholdMs = REVIEW_STALE_DAYS * 24 * 60 * 60 * 1000;

    for (const skillId of skills) {
      const m = masteryMap.get(skillId);
      if (!m) continue;

      if (m.masteryScore < 60 && weaknessIds.has(skillId)) {
        return true;
      }
      if (m.recentTrend < 0) {
        return true;
      }
      if (m.lastPracticedAt) {
        const ageMs = now.getTime() - new Date(m.lastPracticedAt).getTime();
        if (ageMs >= staleThresholdMs) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Score all eligible published Lessons & Puzzles deterministically.
   * Recommendation Score (0..100):
   *   WeaknessRelevance (0..35)
   * + SkillRelevance (0..15)
   * + DifficultyFit (0..20)
   * + PrerequisiteReadiness (0..10)
   * + RecentPerformanceAlign (0..10)
   * + FreshnessAndReview (0..10)
   */
  static async getRecommendations(
    studentId: string | Types.ObjectId,
    limit = 6
  ): Promise<{
    adaptation: DifficultyAdaptationState;
    weaknesses: WeaknessDTO[];
    recommendations: RecommendationItemDTO[];
  }> {
    const sidStr = studentId.toString();
    if (!Types.ObjectId.isValid(sidStr)) {
      throw createHttpError(400, 'Invalid student identifier');
    }
    const sid = new Types.ObjectId(sidStr);

    const student = await StudentProfile.findById(sid)
      .select('_id chessRating level')
      .lean();
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    const masteryList = await MasteryService.getStudentMasteryProfile(sid);
    const weaknesses = await MasteryService.detectWeaknesses(sid, 6);
    const masteryMap = new Map(masteryList.map((m) => [m.skillId, m]));

    const weaknessRankMap = new Map<SkillId, { weakness: WeaknessDTO; rank: number }>();
    weaknesses.forEach((w, idx) => {
      weaknessRankMap.set(w.skill, { weakness: w, rank: idx });
    });
    const weaknessIdSet = new Set(weaknesses.map((w) => w.skill));

    const recentWindowSince = new Date(Date.now() - EXCESSIVE_ATTEMPT_WINDOW_MS);

    const [
      lessons,
      puzzles,
      lessonProgressRows,
      puzzleAttemptRows,
      recentUnsolvedAgg,
      activeClasses,
      recentEvidenceRows,
    ] = await Promise.all([
      Lesson.find({ isPublished: true }).sort({ order: 1, createdAt: 1 }).lean(),
      Puzzle.find({ isPublished: true }).sort({ order: 1, difficulty: 1 }).lean(),
      StudentLessonProgress.find({ studentId: sid }).lean(),
      PuzzleAttempt.find({ studentId: sid })
        .select('puzzleId solved mistakes createdAt')
        .lean(),
      PuzzleAttempt.aggregate([
        {
          $match: {
            studentId: sid,
            solved: false,
            createdAt: { $gte: recentWindowSince },
          },
        },
        { $group: { _id: '$puzzleId', count: { $sum: 1 } } },
      ]),
      TeacherClass.find({ studentIds: sid, isActive: true }).select('_id').lean(),
      MasteryEvidence.find({ studentId: sid })
        .sort({ recordedAt: -1 })
        .limit(8)
        .populate('studentId', '_id')
        .lean(),
    ]);

    const recentOutcomes = recentEvidenceRows.map((ev) => ({
      outcome: ev.delta > 2 ? 'POSITIVE' : ev.delta < 0 ? 'NEGATIVE' : 'MIXED',
      sourceType: ev.sourceType,
    }));

    const adaptation = this.adaptDifficulty(
      student.chessRating,
      weaknesses,
      recentOutcomes
    );

    const activeAssignments =
      activeClasses.length > 0
        ? await TeacherAssignment.find({
            classId: { $in: activeClasses.map((c) => c._id) },
            status: 'ACTIVE',
          })
            .select('contentType lessonId puzzleId')
            .lean()
        : [];

    const assignedLessonIds = new Set(
      activeAssignments
        .filter((a) => a.contentType === 'LESSON' && a.lessonId)
        .map((a) => a.lessonId!.toString())
    );
    const assignedPuzzleIds = new Set(
      activeAssignments
        .filter((a) => a.contentType === 'PUZZLE' && a.puzzleId)
        .map((a) => a.puzzleId!.toString())
    );

    const completedLessonIds = new Set(
      lessonProgressRows.filter((lp) => lp.isCompleted).map((lp) => lp.lessonId.toString())
    );
    const solvedPuzzleIds = new Set(
      puzzleAttemptRows.filter((pa) => pa.solved).map((pa) => pa.puzzleId.toString())
    );
    const attemptedPuzzleIds = new Set(
      puzzleAttemptRows.map((pa) => pa.puzzleId.toString())
    );
    const recentUnsolvedCountMap = new Map(
      recentUnsolvedAgg.map((r) => [r._id.toString(), Number(r.count || 0)])
    );

    const now = new Date();
    const candidates: RecommendationItemDTO[] = [];

    // 1. Evaluate Lesson Candidates (respecting sequential order locks + skill prerequisites)
    let previousLessonCompleted = true;
    for (let idx = 0; idx < lessons.length; idx++) {
      const lesson = lessons[idx];
      const lidStr = lesson._id.toString();
      const isCompleted = completedLessonIds.has(lidStr);
      const isLocked = idx > 0 && !previousLessonCompleted;
      previousLessonCompleted = isCompleted;

      if (isLocked) continue;

      const skills = getLessonSkills(lesson);
      const primarySkill = skills[0] || 'TACTICS';
      const prereqCheck = this.checkPrerequisites(
        primarySkill,
        lesson.prerequisites,
        masteryMap
      );
      if (!prereqCheck.satisfied) continue;

      const needsReview = isCompleted
        ? this.shouldReviewCompletedSkill(skills, masteryMap, weaknessIdSet, now)
        : false;
      if (isCompleted && !needsReview) continue;

      const numericDiff = lessonDifficultyToNumeric(lesson.difficulty);
      const scored = this.scoreCandidate({
        type: 'LESSON',
        contentId: lidStr,
        title: lesson.title,
        description: lesson.description,
        skills,
        numericDiff,
        difficultyLabel:
          lesson.difficulty.charAt(0) + lesson.difficulty.slice(1).toLowerCase(),
        actionHref: `/learn/${lidStr}`,
        isCompleted,
        isReview: needsReview,
        hasBeenAttempted: isCompleted,
        isTeacherAssigned: assignedLessonIds.has(lidStr),
        adaptation,
        masteryMap,
        weaknessRankMap,
      });
      candidates.push(scored);
    }

    // 2. Evaluate Puzzle Candidates
    for (const puzzle of puzzles) {
      const pidStr = puzzle._id.toString();
      const recentFails = recentUnsolvedCountMap.get(pidStr) || 0;
      if (recentFails >= MAX_RECENT_UNSOLVED_ATTEMPTS) continue;

      const isSolved = solvedPuzzleIds.has(pidStr);
      const skills = getPuzzleSkills(puzzle);
      const primarySkill = skills[0] || 'TACTICS';
      const prereqCheck = this.checkPrerequisites(
        primarySkill,
        puzzle.prerequisites,
        masteryMap
      );
      if (!prereqCheck.satisfied) continue;

      const needsReview = isSolved
        ? this.shouldReviewCompletedSkill(skills, masteryMap, weaknessIdSet, now)
        : false;
      if (isSolved && !needsReview) continue;

      const scored = this.scoreCandidate({
        type: 'PUZZLE',
        contentId: pidStr,
        title: puzzle.title,
        description: puzzle.description || `${puzzle.theme.replace(/_/g, ' ')} tactical challenge`,
        skills,
        numericDiff: puzzle.difficulty,
        difficultyLabel: `${numericToTierLabel(puzzle.difficulty)} (${puzzle.difficulty})`,
        actionHref: `/puzzles/${pidStr}`,
        isCompleted: isSolved,
        isReview: needsReview,
        hasBeenAttempted: attemptedPuzzleIds.has(pidStr),
        isTeacherAssigned: assignedPuzzleIds.has(pidStr),
        adaptation,
        masteryMap,
        weaknessRankMap,
      });
      candidates.push(scored);
    }

    // Deterministic sorting: highest score -> uncompleted first -> closer difficulty -> ID
    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isReview !== b.isReview) return a.isReview ? 1 : -1;
      const diffA = Math.abs(a.difficulty - adaptation.targetDifficulty);
      const diffB = Math.abs(b.difficulty - adaptation.targetDifficulty);
      if (diffA !== diffB) return diffA - diffB;
      return a.contentId.localeCompare(b.contentId);
    });

    return {
      adaptation,
      weaknesses,
      recommendations: candidates.slice(0, Math.min(Math.max(1, limit), 15)),
    };
  }

  private static scoreCandidate(input: {
    type: 'LESSON' | 'PUZZLE';
    contentId: string;
    title: string;
    description: string;
    skills: SkillId[];
    numericDiff: number;
    difficultyLabel: string;
    actionHref: string;
    isCompleted: boolean;
    isReview: boolean;
    hasBeenAttempted: boolean;
    isTeacherAssigned: boolean;
    adaptation: DifficultyAdaptationState;
    masteryMap: Map<SkillId, StudentSkillMasteryDTO>;
    weaknessRankMap: Map<SkillId, { weakness: WeaknessDTO; rank: number }>;
  }): RecommendationItemDTO {
    // Pick the highest-priority weakness skill covered by this item if present
    let focusSkill: SkillId = input.skills[0] || 'TACTICS';
    let bestWeakMatch: { weakness: WeaknessDTO; rank: number } | undefined;

    for (const sk of input.skills) {
      const wm = input.weaknessRankMap.get(sk);
      if (wm && (!bestWeakMatch || wm.rank < bestWeakMatch.rank)) {
        bestWeakMatch = wm;
        focusSkill = sk;
      }
    }

    const focusMastery = input.masteryMap.get(focusSkill);
    const masteryScore = focusMastery?.masteryScore ?? 50;
    const skillName = SKILL_TAXONOMY[focusSkill].name;

    // 1. WeaknessRelevance / Natural Progression (0..35)
    let weaknessRelevance = 8;
    const prereqs = SKILL_TAXONOMY[focusSkill].prerequisites;
    const hasStrongPrerequisite =
      prereqs.length > 0 &&
      prereqs.every((p) => {
        const row = input.masteryMap.get(p);
        return row && row.evidenceCount >= 2 && row.masteryScore >= 70;
      });

    if (bestWeakMatch) {
      const rankDecay = Math.max(0, 1 - bestWeakMatch.rank * 0.15);
      weaknessRelevance = Math.round(
        clamp(14, 35, (bestWeakMatch.weakness.weaknessScore / 100) * 35 * rankDecay)
      );
    } else if (hasStrongPrerequisite && input.adaptation.mode === 'STEP_UP') {
      // Reward natural progression to newly unlocked next-tier skills after mastering prerequisite
      weaknessRelevance = 26;
    } else if (hasStrongPrerequisite) {
      weaknessRelevance = 16;
    }

    // 2. SkillRelevance (0..15)
    const isPrimary = input.skills[0] === focusSkill;
    const skillRelevance = isPrimary ? 15 : 10;

    // 3. DifficultyFit (0..20)
    const distance = Math.abs(input.numericDiff - input.adaptation.targetDifficulty);
    const difficultyFit = Math.round(clamp(0, 20, 20 * (1 - distance / 550)));

    // 4. PrerequisiteReadiness (0..10)
    const prerequisiteReadiness =
      SKILL_TAXONOMY[focusSkill].prerequisites.length === 0 || masteryScore >= 45
        ? 10
        : 7;

    // 5. RecentPerformanceAlign (0..10) + Teacher assignment priority
    let recentPerformanceAlign = 6;
    if (input.adaptation.mode === 'EASE_DOWN') {
      recentPerformanceAlign = input.type === 'LESSON' ? 10 : input.numericDiff <= 750 ? 8 : 3;
    } else if (input.adaptation.mode === 'STEP_UP') {
      recentPerformanceAlign = input.type === 'PUZZLE' ? 10 : 7;
    }
    if (input.isTeacherAssigned) {
      recentPerformanceAlign = Math.min(10, recentPerformanceAlign + 3);
    }

    // 6. FreshnessAndReview (0..10)
    const freshnessAndReview = !input.isCompleted
      ? input.hasBeenAttempted
        ? 7
        : 10
      : 5;

    const totalScore = clamp(
      0,
      100,
      weaknessRelevance +
        skillRelevance +
        difficultyFit +
        prerequisiteReadiness +
        recentPerformanceAlign +
        freshnessAndReview
    );

    // Build clear, honest explainability reasons
    let reason = '';
    let childFriendlyReason = '';

    if (input.isReview) {
      reason = `${skillName} mastery is ${masteryScore}% and ready for spaced reinforcement review.`;
      childFriendlyReason = `Great moment for a quick ${skillName} refresher to keep your skills sharp!`;
    } else if (bestWeakMatch && bestWeakMatch.weakness.severity === 'HIGH') {
      reason = `${bestWeakMatch.weakness.reason}; ${input.type.toLowerCase()} fits your adapted ${input.adaptation.targetDifficultyLabel.toLowerCase()} level.`;
      childFriendlyReason = bestWeakMatch.weakness.childFriendlyReason;
    } else if (input.type === 'LESSON' && bestWeakMatch) {
      reason = `Strengthens ${skillName} (${masteryScore}% mastery) with structured step-by-step guidance.`;
      childFriendlyReason = `You're building momentum in ${skillName} — this short lesson will boost your score!`;
    } else if (input.isTeacherAssigned) {
      reason = `Assigned by your coach and matched to ${skillName} (${masteryScore}% mastery).`;
      childFriendlyReason = `Your coach assigned this ${skillName} challenge just for your level!`;
    } else if (input.adaptation.mode === 'STEP_UP') {
      reason = `Strong recent performance unlocks a higher ${input.difficultyLabel} ${skillName} challenge.`;
      childFriendlyReason = `You're on a roll! Ready for a slightly tougher ${skillName} test?`;
    } else {
      reason = `Recommended ${input.type.toLowerCase()} for ${skillName} (${masteryScore}% mastery) at ${input.difficultyLabel}.`;
      childFriendlyReason = `${SKILL_TAXONOMY[focusSkill].childFriendlyGoal}`;
    }

    return {
      type: input.type,
      contentId: input.contentId,
      title: input.title,
      description: input.description,
      skill: focusSkill,
      skillName,
      skills: input.skills,
      difficulty: input.numericDiff,
      difficultyLabel: input.difficultyLabel,
      reason,
      childFriendlyReason,
      score: totalScore,
      isReview: input.isReview,
      isTeacherAssigned: input.isTeacherAssigned,
      masteryScore,
      actionHref: input.actionHref,
      scoreBreakdown: {
        weaknessRelevance,
        skillRelevance,
        difficultyFit,
        prerequisiteReadiness,
        recentPerformanceAlign,
        freshnessAndReview,
      },
    };
  }

  /**
   * Dynamically generate an ordered Personalized Learning Path from student mastery,
   * weakest skill, prerequisite readiness, available lessons/puzzles, failed review
   * items, and next progression target.
   */
  static async getLearningPath(studentId: string | Types.ObjectId): Promise<{
    focusSkill: SkillId;
    focusSkillName: string;
    steps: PersonalizedPathStepDTO[];
  }> {
    const sid = new Types.ObjectId(studentId.toString());
    const [masteryList, weaknesses, lessons, puzzles, lessonProgress, puzzleAttempts] =
      await Promise.all([
        MasteryService.getStudentMasteryProfile(sid),
        MasteryService.detectWeaknesses(sid, 4),
        Lesson.find({ isPublished: true }).sort({ order: 1 }).lean(),
        Puzzle.find({ isPublished: true }).sort({ difficulty: 1 }).lean(),
        StudentLessonProgress.find({ studentId: sid, isCompleted: true })
          .select('lessonId')
          .lean(),
        PuzzleAttempt.find({ studentId: sid })
          .select('puzzleId solved mistakes createdAt')
          .sort({ createdAt: -1 })
          .lean(),
      ]);

    const masteryMap = new Map(masteryList.map((m) => [m.skillId, m]));
    const completedLessonSet = new Set(lessonProgress.map((lp) => lp.lessonId.toString()));
    const solvedPuzzleSet = new Set(
      puzzleAttempts.filter((p) => p.solved).map((p) => p.puzzleId.toString())
    );
    const failedPuzzleSet = new Set(
      puzzleAttempts
        .filter((p) => !p.solved || p.mistakes > 0)
        .map((p) => p.puzzleId.toString())
    );

    const focusSkill: SkillId = weaknesses[0]?.skill || 'TACTICS';
    const focusSkillName = SKILL_TAXONOMY[focusSkill].name;
    const focusMastery = masteryMap.get(focusSkill)?.masteryScore ?? 50;

    const steps: PersonalizedPathStepDTO[] = [];
    const usedPuzzleIds = new Set<string>();
    let stepNum = 1;

    // Step 1: Lesson matching focusSkill (unlocked preferred, else foundational lesson)
    const matchingLessons = lessons.filter((l) => getLessonSkills(l).includes(focusSkill));
    const chosenLesson =
      matchingLessons.find((l) => !completedLessonSet.has(l._id.toString())) ||
      lessons.find((l) => !completedLessonSet.has(l._id.toString())) ||
      matchingLessons[0];

    if (chosenLesson) {
      const lid = chosenLesson._id.toString();
      const idx = lessons.findIndex((l) => l._id.toString() === lid);
      const prevDone =
        idx <= 0 || completedLessonSet.has(lessons[idx - 1]._id.toString());
      const done = completedLessonSet.has(lid);
      steps.push({
        stepNumber: stepNum++,
        stage: 'LEARN',
        type: 'LESSON',
        contentId: lid,
        title: `Study: ${chosenLesson.title}`,
        skill: focusSkill,
        skillName: focusSkillName,
        difficultyLabel: chosenLesson.difficulty,
        status: done ? 'COMPLETED' : prevDone ? 'CURRENT' : 'LOCKED_PREREQUISITE',
        reason: done
          ? `Lesson completed; reinforces ${focusSkillName}.`
          : prevDone
            ? `Build conceptual understanding of ${focusSkillName} (${focusMastery}% mastery).`
            : `Complete "${lessons[idx - 1]?.title}" first to unlock this lesson.`,
        actionHref: `/learn/${lid}`,
      });
    }

    // Step 2 & 3: Easy puzzle + Medium/Step-up puzzle in focusSkill
    const skillPuzzles = puzzles.filter((p) => getPuzzleSkills(p).includes(focusSkill));
    const fallbackPuzzles = skillPuzzles.length > 0 ? skillPuzzles : puzzles;

    const easyPuzzle = fallbackPuzzles.find(
      (p) => !solvedPuzzleSet.has(p._id.toString()) && !usedPuzzleIds.has(p._id.toString())
    ) || fallbackPuzzles[0];

    if (easyPuzzle) {
      const pid = easyPuzzle._id.toString();
      usedPuzzleIds.add(pid);
      const solved = solvedPuzzleSet.has(pid);
      steps.push({
        stepNumber: stepNum++,
        stage: 'PRACTICE',
        type: 'PUZZLE',
        contentId: pid,
        title: `Practice: ${easyPuzzle.title}`,
        skill: focusSkill,
        skillName: focusSkillName,
        difficultyLabel: `${numericToTierLabel(easyPuzzle.difficulty)} (${easyPuzzle.difficulty})`,
        status: solved
          ? 'COMPLETED'
          : steps.every((s) => s.status === 'COMPLETED')
            ? 'CURRENT'
            : 'UPCOMING',
        reason: `Apply ${focusSkillName} patterns on an approachable puzzle.`,
        actionHref: `/puzzles/${pid}`,
      });
    }

    const challengePuzzle = fallbackPuzzles.find(
      (p) =>
        !usedPuzzleIds.has(p._id.toString()) &&
        !solvedPuzzleSet.has(p._id.toString())
    );
    if (challengePuzzle) {
      const pid = challengePuzzle._id.toString();
      usedPuzzleIds.add(pid);
      steps.push({
        stepNumber: stepNum++,
        stage: 'CHALLENGE',
        type: 'PUZZLE',
        contentId: pid,
        title: `Challenge: ${challengePuzzle.title}`,
        skill: focusSkill,
        skillName: focusSkillName,
        difficultyLabel: `${numericToTierLabel(challengePuzzle.difficulty)} (${challengePuzzle.difficulty})`,
        status: 'UPCOMING',
        reason: `Step up difficulty to strengthen ${focusSkillName} under tougher positions.`,
        actionHref: `/puzzles/${pid}`,
      });
    }

    // Step 4: Review a struggled puzzle if student previously made mistakes
    const reviewPuzzle = puzzles.find(
      (p) =>
        failedPuzzleSet.has(p._id.toString()) && !solvedPuzzleSet.has(p._id.toString())
    ) || puzzles.find((p) => failedPuzzleSet.has(p._id.toString()));

    if (reviewPuzzle && !usedPuzzleIds.has(reviewPuzzle._id.toString())) {
      const pid = reviewPuzzle._id.toString();
      usedPuzzleIds.add(pid);
      const rSkill = getPuzzleSkills(reviewPuzzle)[0] || focusSkill;
      steps.push({
        stepNumber: stepNum++,
        stage: 'REVIEW',
        type: 'PUZZLE',
        contentId: pid,
        title: `Review Missed Tactic: ${reviewPuzzle.title}`,
        skill: rSkill,
        skillName: SKILL_TAXONOMY[rSkill].name,
        difficultyLabel: `${numericToTierLabel(reviewPuzzle.difficulty)} (${reviewPuzzle.difficulty})`,
        status: solvedPuzzleSet.has(pid) ? 'UPCOMING' : 'CURRENT',
        reason: 'Revisit a puzzle where previous mistakes occurred to turn errors into mastery.',
        actionHref: `/puzzles/${pid}`,
      });
    }

    // Step 5: Unlock next dependent advanced skill or move to secondary weakness
    const unlockedNextSkill = SKILL_IDS.find((sidKey) =>
      SKILL_TAXONOMY[sidKey].prerequisites.includes(focusSkill)
    );
    const nextSkill: SkillId =
      unlockedNextSkill || weaknesses[1]?.skill || 'STRATEGY';

    steps.push({
      stepNumber: stepNum,
      stage: 'NEXT_SKILL',
      type: 'SKILL_GOAL',
      contentId: null,
      title: `Next Milestone: ${SKILL_TAXONOMY[nextSkill].name}`,
      skill: nextSkill,
      skillName: SKILL_TAXONOMY[nextSkill].name,
      difficultyLabel: `Tier ${SKILL_TAXONOMY[nextSkill].difficultyTier}`,
      status:
        focusMastery >= PREREQUISITE_MASTERY_THRESHOLD
          ? 'UPCOMING'
          : 'LOCKED_PREREQUISITE',
      reason:
        focusMastery >= PREREQUISITE_MASTERY_THRESHOLD
          ? `${focusSkillName} prerequisite met (${focusMastery}%). Ready for ${SKILL_TAXONOMY[nextSkill].name}!`
          : `Reach ${PREREQUISITE_MASTERY_THRESHOLD}% in ${focusSkillName} (currently ${focusMastery}%) to unlock ${SKILL_TAXONOMY[nextSkill].name}.`,
      actionHref: null,
    });

    return {
      focusSkill,
      focusSkillName,
      steps,
    };
  }

  /**
   * Role-safe adaptive summary shared into Teacher & Parent portals via ActivityService.
   */
  static async getRoleInsightsSummary(studentId: string | Types.ObjectId) {
    const [masteryProfile, recData] = await Promise.all([
      MasteryService.getStudentMasteryProfile(studentId),
      this.getRecommendations(studentId, 3),
    ]);

    const practiced = masteryProfile.filter((m) => m.evidenceCount > 0);
    const strongestSkills = practiced
      .slice()
      .sort((a, b) => {
        if (b.masteryScore !== a.masteryScore) return b.masteryScore - a.masteryScore;
        return b.confidence - a.confidence;
      })
      .slice(0, 3)
      .map((s) => ({
        skillId: s.skillId,
        skillName: s.name,
        masteryScore: s.masteryScore,
        confidence: s.confidence,
        statusLabel: s.statusLabel,
      }));

    const weakestSkills = recData.weaknesses.slice(0, 3).map((w) => ({
      skillId: w.skill,
      skillName: w.skillName,
      masteryScore: w.masteryScore,
      confidence: w.confidence,
      severity: w.severity,
      reason: w.reason,
    }));

    const recentImprovements = practiced
      .filter((s) => s.recentTrend > 0)
      .sort((a, b) => b.recentTrend - a.recentTrend)
      .slice(0, 3)
      .map((s) => ({
        skillId: s.skillId,
        skillName: s.name,
        masteryScore: s.masteryScore,
        recentDelta: s.recentTrend,
      }));

    const topRec = recData.recommendations[0] || null;

    // Parent-safe high-level summary without overwhelming scores or granular noise
    const topStrength = strongestSkills[0];
    const topWeak = weakestSkills[0];

    const parentSummary = {
      currentLearningFocus: topRec
        ? topRec.skillName
        : topWeak
          ? topWeak.skillName
          : 'Core Chess Foundations',
      strengthLabel: topStrength
        ? `${topStrength.skillName} — ${topStrength.statusLabel}`
        : 'Building Early Chess Habits',
      needsPracticeLabel: topWeak
        ? `${topWeak.skillName} — ${topWeak.severity === 'HIGH' ? 'Needs Support' : 'Developing'}`
        : 'Balanced Progress Across Skills',
      nextGoal: topRec
        ? `Try: ${topRec.title}`
        : 'Complete 3 tactical puzzles this week',
    };

    return {
      strongestSkills,
      weakestSkills,
      recentImprovements,
      recommendedNext: topRec
        ? {
            type: topRec.type,
            title: topRec.title,
            skill: topRec.skill,
            skillName: topRec.skillName,
            difficultyLabel: topRec.difficultyLabel,
            reason: topRec.reason,
          }
        : null,
      parentSummary,
    };
  }
}
