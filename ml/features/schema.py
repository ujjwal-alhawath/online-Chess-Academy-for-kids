from __future__ import annotations

from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator

ML_FEATURE_VERSION = "v1"
ML_MIN_PRODUCTION_TRAINING_ROWS = 100

ML_FEATURE_KEYS: List[str] = [
    "overallMastery",
    "targetSkillMastery",
    "targetSkillConfidence",
    "evidenceCount",
    "recentMasteryTrend",
    "weakSkillCount",
    "puzzleAttemptsTotal",
    "puzzleSuccessRate",
    "recentPuzzleFailureRate",
    "avgRecentMistakes",
    "avgRecentHints",
    "puzzleRetryCount",
    "targetDifficulty",
    "difficultyGap",
    "lessonCompletionCount",
    "incompleteLessonCount",
    "hoursSinceLastLesson",
    "estimatedRating",
    "recentGameWinRate",
    "recentResignationRate",
    "tournamentParticipationCount",
    "engagementRiskSignal",
    "engagementConfidence",
    "activityCount7d",
    "hoursSinceLastActivity",
]

FEATURE_HUMAN_LABELS: Dict[str, str] = {
    "overallMastery": "Overall curriculum mastery score",
    "targetSkillMastery": "Current mastery in target chess skill",
    "targetSkillConfidence": "Evidence confidence in target skill",
    "evidenceCount": "Total recorded mastery observations",
    "recentMasteryTrend": "Recent skill mastery trajectory",
    "weakSkillCount": "Number of skills needing reinforcement",
    "puzzleAttemptsTotal": "Total historical puzzle attempts",
    "puzzleSuccessRate": "Historical puzzle solve rate",
    "recentPuzzleFailureRate": "Recent puzzle miss / high-mistake rate",
    "avgRecentMistakes": "Average mistakes in recent puzzles",
    "avgRecentHints": "Average hints used in recent puzzles",
    "puzzleRetryCount": "Prior retries on similar target item",
    "targetDifficulty": "Target content difficulty rating",
    "difficultyGap": "Difficulty gap above estimated player rating",
    "lessonCompletionCount": "Completed interactive lessons",
    "incompleteLessonCount": "In-progress or unfinished lessons",
    "hoursSinceLastLesson": "Time elapsed since last completed lesson",
    "estimatedRating": "Point-in-time estimated chess rating",
    "recentGameWinRate": "Recent game win rate",
    "recentResignationRate": "Recent game early-resignation rate",
    "tournamentParticipationCount": "Prior tournament participations",
    "engagementRiskSignal": "Recent learning frustration/struggle signal",
    "engagementConfidence": "Confidence in current engagement context",
    "activityCount7d": "Learning and play sessions in past 7 days",
    "hoursSinceLastActivity": "Time elapsed since last learning activity",
}


class FeatureVectorV1(BaseModel):
    model_config = ConfigDict(extra="forbid")

    overallMastery: float = Field(..., ge=0.0, le=100.0)
    targetSkillMastery: float = Field(..., ge=0.0, le=100.0)
    targetSkillConfidence: float = Field(..., ge=0.0, le=1.0)
    evidenceCount: float = Field(..., ge=0.0, le=100000.0)
    recentMasteryTrend: float = Field(..., ge=-100.0, le=100.0)
    weakSkillCount: float = Field(..., ge=0.0, le=50.0)
    puzzleAttemptsTotal: float = Field(..., ge=0.0, le=100000.0)
    puzzleSuccessRate: float = Field(..., ge=0.0, le=1.0)
    recentPuzzleFailureRate: float = Field(..., ge=0.0, le=1.0)
    avgRecentMistakes: float = Field(..., ge=0.0, le=20.0)
    avgRecentHints: float = Field(..., ge=0.0, le=20.0)
    puzzleRetryCount: float = Field(..., ge=0.0, le=1000.0)
    targetDifficulty: float = Field(..., ge=200.0, le=3000.0)
    difficultyGap: float = Field(..., ge=-2500.0, le=2500.0)
    lessonCompletionCount: float = Field(..., ge=0.0, le=10000.0)
    incompleteLessonCount: float = Field(..., ge=0.0, le=10000.0)
    hoursSinceLastLesson: float = Field(..., ge=0.0, le=8760.0)
    estimatedRating: float = Field(..., ge=200.0, le=3000.0)
    recentGameWinRate: float = Field(..., ge=0.0, le=1.0)
    recentResignationRate: float = Field(..., ge=0.0, le=1.0)
    tournamentParticipationCount: float = Field(..., ge=0.0, le=10000.0)
    engagementRiskSignal: float = Field(..., ge=0.0, le=1.0)
    engagementConfidence: float = Field(..., ge=0.0, le=1.0)
    activityCount7d: float = Field(..., ge=0.0, le=10000.0)
    hoursSinceLastActivity: float = Field(..., ge=0.0, le=8760.0)

    def to_ordered_list(self) -> List[float]:
        return [float(getattr(self, key)) for key in ML_FEATURE_KEYS]


class PredictLearningRiskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    studentHash: str = Field(..., min_length=8, max_length=128)
    featureVersion: str = Field(...)
    targetType: Literal["PUZZLE", "LESSON"] = "PUZZLE"
    features: FeatureVectorV1
    moderateThreshold: float = Field(default=0.40, ge=0.1, le=0.9)
    highThreshold: float = Field(default=0.70, ge=0.15, le=0.95)

    @field_validator("featureVersion")
    @classmethod
    def check_feature_version(cls, v: str) -> str:
        if v != ML_FEATURE_VERSION:
            raise ValueError(f"Unsupported featureVersion '{v}'. Expected '{ML_FEATURE_VERSION}'.")
        return v

    @field_validator("highThreshold")
    @classmethod
    def check_thresholds(cls, v: float, info) -> float:
        mod = info.data.get("moderateThreshold", 0.40)
        if v <= mod:
            raise ValueError("highThreshold must be strictly greater than moderateThreshold")
        return v


class FeatureFactorDTO(BaseModel):
    feature: str
    label: str
    direction: Literal["INCREASES_RISK", "DECREASES_RISK"]
    contribution: float
    value: float


class PredictLearningRiskResponse(BaseModel):
    predictionStatus: Literal["READY", "NOT_READY"]
    reason: Optional[str] = None
    modelVersion: Optional[str] = None
    featureVersion: str = ML_FEATURE_VERSION
    trainingOrigin: Optional[str] = None
    probability: Optional[float] = None
    riskLevel: Optional[Literal["LOW", "MODERATE", "HIGH"]] = None
    predictionLabel: Optional[Literal["READY", "MODERATE_CHALLENGE", "ELEVATED_STRUGGLE_RISK"]] = None
    topFactors: List[FeatureFactorDTO] = []
