export interface AdaptiveRecommendationItem {
  type: 'LESSON' | 'PUZZLE';
  contentId: string;
  title: string;
  description: string;
  skill: string;
  skillName: string;
  skills: string[];
  difficulty: number;
  difficultyLabel: string;
  reason: string;
  childFriendlyReason: string;
  score: number;
  isReview: boolean;
  isTeacherAssigned: boolean;
  masteryScore: number;
  actionHref: string;
  mlSupportHint?: string | null;
}

export interface AdaptiveNextResponse {
  success: boolean;
  recommendation: AdaptiveRecommendationItem | null;
  adaptation: {
    mode: 'EASE_DOWN' | 'STEADY' | 'STEP_UP';
    difficultyLabel: string;
    reason: string;
  };
  engagement?: {
    state: string;
    stateLabel: string;
    childFriendlyMessage: string;
  };
}

export interface AdaptiveRecommendationsResponse {
  success: boolean;
  adaptation: {
    mode: 'EASE_DOWN' | 'STEADY' | 'STEP_UP';
    targetDifficulty: number;
    difficultyLabel: string;
    reason: string;
  };
  recommendations: AdaptiveRecommendationItem[];
}

export interface StudentSkillMasteryItem {
  skillId: string;
  name: string;
  category: 'FOUNDATION' | 'TACTICAL' | 'ENDGAME' | 'STRATEGIC';
  description: string;
  childFriendlyGoal: string;
  difficultyTier: 1 | 2 | 3;
  prerequisites: string[];
  masteryScore: number;
  confidence: number;
  evidenceCount: number;
  successCount: number;
  failureCount: number;
  statusLabel: 'Unassessed' | 'Developing' | 'Practicing' | 'Strong' | 'Mastered';
  recentTrend: number;
  lastPracticedAt: string | null;
}

export interface AdaptiveMasteryResponse {
  success: boolean;
  summary: {
    totalSkills: number;
    evaluatedSkills: number;
    averageMastery: number;
  };
  skills: StudentSkillMasteryItem[];
}

export interface AdaptiveWeaknessItem {
  skill: string;
  skillName: string;
  category: string;
  masteryScore: number;
  confidence: number;
  evidenceCount: number;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  weaknessScore: number;
  reason: string;
  childFriendlyReason: string;
}

export interface AdaptiveLearningPathStep {
  stepNumber: number;
  stage: 'LEARN' | 'PRACTICE' | 'CHALLENGE' | 'REVIEW' | 'NEXT_SKILL';
  type: 'LESSON' | 'PUZZLE' | 'SKILL_GOAL';
  contentId: string | null;
  title: string;
  skill: string;
  skillName: string;
  difficultyLabel: string;
  status: 'COMPLETED' | 'CURRENT' | 'UPCOMING' | 'LOCKED_PREREQUISITE';
  reason: string;
  actionHref: string | null;
}

export interface AdaptiveLearningPathResponse {
  success: boolean;
  focusSkill: string;
  focusSkillName: string;
  steps: AdaptiveLearningPathStep[];
}

export interface AdaptiveRoleInsights {
  strongestSkills: Array<{
    skillId: string;
    skillName: string;
    masteryScore: number;
    confidence: number;
    statusLabel: string;
  }>;
  weakestSkills: Array<{
    skillId: string;
    skillName: string;
    masteryScore: number;
    confidence: number;
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    reason: string;
  }>;
  recentImprovements: Array<{
    skillId: string;
    skillName: string;
    masteryScore: number;
    recentDelta: number;
  }>;
  recommendedNext: {
    type: 'LESSON' | 'PUZZLE';
    title: string;
    skill: string;
    skillName: string;
    difficultyLabel: string;
    reason: string;
  } | null;
  engagement?: {
    state: string;
    stateLabel: string;
    confidence: number;
    source: string;
    trend: 'IMPROVING' | 'STEADY' | 'NEEDS_SUPPORT';
    reason: string;
    suggestedResponse: string;
    observedAt: string;
    disclaimer: string;
  } | null;
  mlLearningRisk?: {
    status: 'READY' | 'NOT_READY' | 'INSUFFICIENT_DATA' | 'FALLBACK_UNAVAILABLE';
    estimateLabel: string;
    riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | null;
    riskClass: string;
    probabilityPercent: number | null;
    modelVersion: string | null;
    featureVersion: string;
    isSyntheticTestModel: boolean;
    trainingOrigin: string | null;
    topFactors: Array<{
      feature: string;
      label: string;
      direction: 'INCREASES_RISK' | 'DECREASES_RISK';
      contribution: number;
      value: number;
    }>;
    suggestedAction: string;
    disclaimer: string;
  } | null;
  parentSummary: {
    currentLearningFocus: string;
    strengthLabel: string;
    needsPracticeLabel: string;
    nextGoal: string;
    learningSignalLabel?: string;
    recommendedSupport?: string;
    learningRiskSupport?: {
      supportLevelLabel: string;
      summary: string;
      suggestedSupportAction: string;
      factorsSummary: string[];
    } | null;
  };
}

export type StudentFeelingChoice =
  | 'CONFIDENT'
  | 'GOOD'
  | 'OKAY'
  | 'DIFFICULT'
  | 'FRUSTRATED';

export interface SubmitReflectionResponse {
  success: boolean;
  message: string;
  duplicatePrevented: boolean;
  reflection: {
    id: string;
    mood: string;
    activityType: string;
    createdAt: string;
  };
  engagement: {
    state: string;
    stateLabel: string;
    childFriendlyMessage: string;
    source: string;
    observedAt: string;
    expiresAt: string;
  };
}
