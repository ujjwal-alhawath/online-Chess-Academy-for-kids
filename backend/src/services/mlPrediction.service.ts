import fs from 'fs';
import path from 'path';
import { Types } from 'mongoose';
import { config, resolveMlServiceUrl } from '../config/env';
import { SkillId } from '../config/skills';
import { logger } from '../utils/logger';
import {
  LearningRiskClass,
  ModelPredictionLog,
  PredictionStatus,
} from '../models/ModelPredictionLog';
import {
  MLFeatureService,
  ML_FEATURE_VERSION,
} from './mlFeature.service';

export const ML_MODERATE_RISK_THRESHOLD = 0.40;
export const ML_HIGH_RISK_THRESHOLD = 0.70;
const ML_HTTP_TIMEOUT_MS = 1200;

export type MLRiskLevel = 'LOW' | 'MODERATE' | 'HIGH';

export interface MLExplainableFactorDTO {
  feature: string;
  label: string;
  direction: 'INCREASES_RISK' | 'DECREASES_RISK';
  contribution: number;
  value: number;
}

export interface TeacherMLRiskViewDTO {
  status: 'READY' | 'NOT_READY' | 'INSUFFICIENT_DATA' | 'FALLBACK_UNAVAILABLE';
  estimateLabel: string;
  riskLevel: MLRiskLevel | null;
  riskClass: LearningRiskClass;
  probabilityPercent: number | null;
  modelVersion: string | null;
  featureVersion: string;
  isSyntheticTestModel: boolean;
  trainingOrigin: string | null;
  topFactors: MLExplainableFactorDTO[];
  suggestedAction: string;
  disclaimer: string;
}

export interface ParentMLSupportViewDTO {
  supportLevelLabel: string;
  summary: string;
  suggestedSupportAction: string;
  factorsSummary: string[];
}

export interface MLPredictionResult {
  available: boolean;
  fallbackActive: boolean;
  status: PredictionStatus;
  reason: string;
  modelVersion: string | null;
  featureVersion: string;
  trainingOrigin: string | null;
  isSyntheticTestModel: boolean;
  probability: number | null;
  riskLevel: MLRiskLevel | null;
  riskClass: LearningRiskClass;
  topFactors: MLExplainableFactorDTO[];
  childFriendlyHint: string | null;
  teacherView: TeacherMLRiskViewDTO;
  parentView: ParentMLSupportViewDTO;
}

interface PythonPredictResponse {
  predictionStatus: 'READY' | 'NOT_READY';
  reason?: string | null;
  modelVersion?: string | null;
  featureVersion: string;
  trainingOrigin?: string | null;
  probability?: number | null;
  riskLevel?: MLRiskLevel | null;
  predictionLabel?: 'READY' | 'MODERATE_CHALLENGE' | 'ELEVATED_STRUGGLE_RISK' | null;
  topFactors?: MLExplainableFactorDTO[];
}

const ML_FALLBACK_WARN_INTERVAL_MS = 60000;
let lastMlUnavailableWarnAt = 0;

function logMlUnavailableThrottled(reason: string): void {
  const now = Date.now();
  if (now - lastMlUnavailableWarnAt < ML_FALLBACK_WARN_INTERVAL_MS) {
    return;
  }
  lastMlUnavailableWarnAt = now;
  logger.warn('ML sidecar unavailable; deterministic Phase 10+11 fallback active', {
    service: 'chess-hero-ml-client',
    eventType: 'ML_SIDECAR_UNAVAILABLE',
    reason,
  });
}

function getMlServiceUrl(): string {
  return resolveMlServiceUrl();
}

function getMlInternalSecret(): string {
  return process.env.ML_INTERNAL_SECRET || config.mlInternalSecret;
}

function buildFallbackResult(
  status: Exclude<PredictionStatus, 'PREDICTED'>,
  reason: string,
  modelVersion: string | null = null
): MLPredictionResult {
  return {
    available: false,
    fallbackActive: true,
    status,
    reason,
    modelVersion,
    featureVersion: ML_FEATURE_VERSION,
    trainingOrigin: null,
    isSyntheticTestModel: false,
    probability: null,
    riskLevel: null,
    riskClass: 'UNKNOWN',
    topFactors: [],
    childFriendlyHint: null,
    teacherView: {
      status: status === 'INSUFFICIENT_DATA' ? 'INSUFFICIENT_DATA' : status === 'NOT_READY' ? 'NOT_READY' : 'FALLBACK_UNAVAILABLE',
      estimateLabel: 'AI-assisted learning estimate',
      riskLevel: null,
      riskClass: 'UNKNOWN',
      probabilityPercent: null,
      modelVersion,
      featureVersion: ML_FEATURE_VERSION,
      isSyntheticTestModel: false,
      trainingOrigin: null,
      topFactors: [],
      suggestedAction: 'Using explainable adaptive mastery & engagement rules until sufficient historical ML observations exist.',
      disclaimer: 'Learning-support indicator only (not a medical or psychological diagnosis). Deterministic adaptive engine active.',
    },
    parentView: {
      supportLevelLabel: 'Standard Guided Practice',
      summary: 'Your child is receiving personalized recommendations based on curriculum mastery and recent practice.',
      suggestedSupportAction: 'Encourage steady short practice sessions and celebrate completed skills.',
      factorsSummary: ['Guided by current mastery and recent puzzle progress'],
    },
  };
}

function buildChildSafeHint(riskLevel: MLRiskLevel): string | null {
  if (riskLevel === 'HIGH') {
    return "Let's strengthen the key building blocks first with a friendly step-by-step challenge!";
  }
  if (riskLevel === 'MODERATE') {
    return 'A quick focused warm-up will help make this chess idea feel super smooth.';
  }
  return null;
}

function buildTeacherSuggestedAction(
  riskLevel: MLRiskLevel,
  topFactors: MLExplainableFactorDTO[]
): string {
  const lead = topFactors.find((f) => f.direction === 'INCREASES_RISK')?.label;
  if (riskLevel === 'HIGH') {
    return lead
      ? `Temporarily reduce puzzle jump difficulty and assign guided foundational review addressing: ${lead.toLowerCase()}.`
      : 'Temporarily ease difficulty and review foundational patterns before higher-rated puzzles.';
  }
  if (riskLevel === 'MODERATE') {
    return lead
      ? `Provide targeted reinforcement at current tier while monitoring: ${lead.toLowerCase()}.`
      : 'Keep steady pace with one reinforcing lesson before increasing difficulty.';
  }
  return 'Student trajectory looks steady; normal curriculum progression or gentle challenge step-up is appropriate.';
}

function buildParentSupportView(
  riskLevel: MLRiskLevel,
  topFactors: MLExplainableFactorDTO[]
): ParentMLSupportViewDTO {
  const riskDrivers = topFactors
    .filter((f) => f.direction === 'INCREASES_RISK')
    .slice(0, 2)
    .map((f) => f.label);

  const positiveDrivers = topFactors
    .filter((f) => f.direction === 'DECREASES_RISK')
    .slice(0, 2)
    .map((f) => f.label);

  if (riskLevel === 'HIGH') {
    return {
      supportLevelLabel: 'Extra Guided Practice Suggested',
      summary:
        'Recent learning patterns suggest upcoming puzzles in this topic may feel extra challenging right now, so Chess Hero has gently paced next steps.',
      suggestedSupportAction:
        'Try a short interactive lesson or slightly easier puzzle together before moving up.',
      factorsSummary:
        riskDrivers.length > 0
          ? riskDrivers
          : ['Recent difficult puzzle attempts', 'Skill confidence still building'],
    };
  }
  if (riskLevel === 'MODERATE') {
    return {
      supportLevelLabel: 'Steady Reinforcement Helpful',
      summary:
        'Progress is developing nicely with a few challenging spots where focused repetition will build stronger confidence.',
      suggestedSupportAction: 'Encourage one short practice round focusing on accuracy over speed.',
      factorsSummary:
        riskDrivers.length > 0
          ? riskDrivers
          : ['Mixed recent accuracy in current skill tier'],
    };
  }
  return {
    supportLevelLabel: 'On Track & Confident',
    summary:
      'Current learning signals indicate strong readiness for the recommended practice path.',
    suggestedSupportAction:
      'Keep up regular balanced practice across puzzles, lessons, and friendly games.',
    factorsSummary:
      positiveDrivers.length > 0
        ? positiveDrivers
        : ['Consistent recent puzzle solving and skill mastery'],
  };
}

export class MLPredictionService {
  /**
   * Request explainable upcoming struggle-risk prediction from the isolated Python ML service.
   * Always degrades gracefully to deterministic Phase 10+11 fallback when data or ML model is unavailable.
   */
  static async predictLearningRisk(input: {
    studentId: string | Types.ObjectId;
    target?: {
      contentType?: 'LESSON' | 'PUZZLE';
      contentId?: string;
      skill?: SkillId;
      difficulty?: number;
    };
    nowMs?: number;
    persistLog?: boolean;
  }): Promise<MLPredictionResult> {
    const sid = new Types.ObjectId(input.studentId.toString());
    const { features, sufficientData } = await MLFeatureService.extractLiveFeatures(
      sid,
      {
        contentId: input.target?.contentId,
        skill: input.target?.skill,
        difficulty: input.target?.difficulty,
      },
      input.nowMs
    );

    if (!sufficientData) {
      return buildFallbackResult(
        'INSUFFICIENT_DATA',
        'Insufficient longitudinal student history for ML prediction; deterministic adaptive rules active.'
      );
    }

    const studentHash = MLFeatureService.hashStudentId(sid.toString());
    const targetType = input.target?.contentType === 'LESSON' ? 'LESSON' : 'PUZZLE';
    let pyPayload: PythonPredictResponse;

    try {
      const response = await fetch(`${getMlServiceUrl()}/internal/predict/learning-risk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-ml-secret': getMlInternalSecret(),
        },
        body: JSON.stringify({
          studentHash,
          featureVersion: ML_FEATURE_VERSION,
          targetType,
          features,
          moderateThreshold: ML_MODERATE_RISK_THRESHOLD,
          highThreshold: ML_HIGH_RISK_THRESHOLD,
        }),
        signal: AbortSignal.timeout(ML_HTTP_TIMEOUT_MS),
      });

      if (!response.ok) {
        logMlUnavailableThrottled(`HTTP_${response.status}`);
        return buildFallbackResult(
          'FALLBACK_UNAVAILABLE',
          `ML service responded HTTP ${response.status}; using deterministic adaptive engine.`
        );
      }
      pyPayload = (await response.json()) as PythonPredictResponse;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ML connection unavailable';
      logMlUnavailableThrottled(msg);
      return buildFallbackResult(
        'FALLBACK_UNAVAILABLE',
        `ML sidecar unavailable (${msg}); using deterministic adaptive engine.`
      );
    }

    if (pyPayload.predictionStatus !== 'READY' || typeof pyPayload.probability !== 'number') {
      const reason = pyPayload.reason || 'ML production model NOT_READY due to insufficient training rows';
      const res = buildFallbackResult('NOT_READY', reason, pyPayload.modelVersion || null);
      if (input.persistLog) {
        this.logPredictionAsync({
          studentId: sid,
          modelVersion: pyPayload.modelVersion || 'none',
          featureVersion: pyPayload.featureVersion || ML_FEATURE_VERSION,
          predictionStatus: 'NOT_READY',
          riskClass: 'UNKNOWN',
          probability: null,
          targetContentType: input.target?.contentType || 'GENERAL',
          targetContentId: input.target?.contentId || null,
          topFactorNames: [],
        });
      }
      return res;
    }

    const probability = Math.max(0, Math.min(1, pyPayload.probability));
    const riskLevel: MLRiskLevel =
      pyPayload.riskLevel ||
      (probability >= ML_HIGH_RISK_THRESHOLD
        ? 'HIGH'
        : probability >= ML_MODERATE_RISK_THRESHOLD
          ? 'MODERATE'
          : 'LOW');

    const riskClass: LearningRiskClass =
      riskLevel === 'HIGH'
        ? 'ELEVATED_STRUGGLE_RISK'
        : riskLevel === 'MODERATE'
          ? 'MODERATE'
          : 'LOW';

    const topFactors = Array.isArray(pyPayload.topFactors) ? pyPayload.topFactors : [];
    const trainingOrigin = pyPayload.trainingOrigin || 'REAL_PRODUCTION_DB';
    const isSyntheticTestModel = trainingOrigin.toUpperCase().includes('SYNTHETIC');
    const modelVersion = pyPayload.modelVersion || 'production-v1';

    if (input.persistLog !== false) {
      this.logPredictionAsync({
        studentId: sid,
        modelVersion,
        featureVersion: pyPayload.featureVersion || ML_FEATURE_VERSION,
        predictionStatus: 'PREDICTED',
        riskClass,
        probability,
        targetContentType: input.target?.contentType || 'GENERAL',
        targetContentId: input.target?.contentId || null,
        topFactorNames: topFactors.slice(0, 5).map((f) => f.feature),
      });
    }

    return {
      available: true,
      fallbackActive: false,
      status: 'PREDICTED',
      reason: 'ML prediction served via calibrated explainable model',
      modelVersion,
      featureVersion: pyPayload.featureVersion || ML_FEATURE_VERSION,
      trainingOrigin,
      isSyntheticTestModel,
      probability,
      riskLevel,
      riskClass,
      topFactors,
      childFriendlyHint: buildChildSafeHint(riskLevel),
      teacherView: {
        status: 'READY',
        estimateLabel: 'AI-assisted learning estimate',
        riskLevel,
        riskClass,
        probabilityPercent: Math.round(probability * 100),
        modelVersion,
        featureVersion: pyPayload.featureVersion || ML_FEATURE_VERSION,
        isSyntheticTestModel,
        trainingOrigin,
        topFactors,
        suggestedAction: buildTeacherSuggestedAction(riskLevel, topFactors),
        disclaimer: isSyntheticTestModel
          ? 'Running pipeline-test model weights (NOT production clinical or diagnostic assessment).'
          : 'AI-assisted learning-support estimate (not a medical, clinical, or permanent label).',
      },
      parentView: buildParentSupportView(riskLevel, topFactors),
    };
  }

  private static logPredictionAsync(entry: {
    studentId: Types.ObjectId;
    modelVersion: string;
    featureVersion: string;
    predictionStatus: PredictionStatus;
    riskClass: LearningRiskClass;
    probability: number | null;
    targetContentType: 'LESSON' | 'PUZZLE' | 'GENERAL';
    targetContentId: string | null;
    topFactorNames: string[];
  }): void {
    const retainUntil = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    // Avoid flooding identical logs within 60 seconds for rapid dashboard refreshes
    const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
    ModelPredictionLog.findOne({
      studentId: entry.studentId,
      modelVersion: entry.modelVersion,
      predictionStatus: entry.predictionStatus,
      predictedAt: { $gte: oneMinuteAgo },
    })
      .select('_id')
      .lean()
      .then((existing) => {
        if (existing) return null;
        return ModelPredictionLog.create({
          studentId: entry.studentId,
          modelVersion: entry.modelVersion,
          featureVersion: entry.featureVersion,
          predictionStatus: entry.predictionStatus,
          riskClass: entry.riskClass,
          probability: entry.probability,
          thresholdUsed: ML_HIGH_RISK_THRESHOLD,
          targetContentType: entry.targetContentType,
          targetContentId: entry.targetContentId,
          actualOutcome: 'PENDING',
          topFactorNames: entry.topFactorNames,
          predictedAt: new Date(),
          resolvedAt: null,
          retainUntil,
        });
      })
      .catch(() => {
        // Silent fail: telemetry logging must never interrupt learning flows
      });
  }

  /**
   * Resolve pending prediction logs once the student completes/struggles in a puzzle or lesson
   * so real-world calibration & drift can be monitored continuously.
   */
  static async resolvePendingOutcomes(input: {
    studentId: string | Types.ObjectId;
    outcome: 'SUCCEEDED' | 'STRUGGLED';
    contentType?: 'LESSON' | 'PUZZLE';
    contentId?: string;
  }): Promise<void> {
    try {
      const sid = new Types.ObjectId(input.studentId.toString());
      const windowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const latestPending = await ModelPredictionLog.findOne({
        studentId: sid,
        predictionStatus: 'PREDICTED',
        actualOutcome: 'PENDING',
        predictedAt: { $gte: windowStart },
        ...(input.contentId ? { $or: [{ targetContentId: input.contentId }, { targetContentType: 'GENERAL' }] } : {}),
      }).sort({ predictedAt: -1 });

      if (latestPending) {
        latestPending.actualOutcome = input.outcome;
        latestPending.resolvedAt = new Date();
        await latestPending.save();
      }
    } catch {
      // Telemetry resolution is best-effort
    }
  }

  /**
   * Aggregate ML model readiness, prediction telemetry, and drift monitoring metrics for teachers/admins.
   */
  static async getMonitoringOverview(days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    let productionStatus: Record<string, unknown> = { status: 'NOT_READY', reason: 'UNCHECKED' };
    try {
      const statusPath = path.resolve(process.cwd(), '..', 'ml', 'models', 'production_status.json');
      const altStatusPath = path.resolve(process.cwd(), 'ml', 'models', 'production_status.json');
      const chosen = fs.existsSync(statusPath) ? statusPath : altStatusPath;
      if (fs.existsSync(chosen)) {
        productionStatus = JSON.parse(fs.readFileSync(chosen, 'utf-8'));
      }
    } catch {
      // ignore missing file
    }

    let sidecarHealth: Record<string, unknown> = { status: 'unreachable', modelReady: false };
    try {
      const resp = await fetch(`${getMlServiceUrl()}/health`, {
        signal: AbortSignal.timeout(800),
      });
      if (resp.ok) {
        sidecarHealth = (await resp.json()) as Record<string, unknown>;
      }
    } catch {
      // sidecar offline
    }

    const logs = await ModelPredictionLog.find({ predictedAt: { $gte: since } })
      .sort({ predictedAt: -1 })
      .limit(500)
      .lean();

    const predictedLogs = logs.filter((l) => l.predictionStatus === 'PREDICTED');
    const resolvedLogs = predictedLogs.filter((l) => l.actualOutcome !== 'PENDING');
    const agreementCount = resolvedLogs.filter((l) => {
      const predictedHigh =
        l.riskClass === 'ELEVATED_STRUGGLE_RISK' || (l.probability ?? 0) >= ML_MODERATE_RISK_THRESHOLD;
      return predictedHigh ? l.actualOutcome === 'STRUGGLED' : l.actualOutcome === 'SUCCEEDED';
    }).length;

    return {
      windowDays: days,
      productionStatus,
      sidecarHealth,
      telemetry: {
        totalLoggedEvents: logs.length,
        predictedCount: predictedLogs.length,
        fallbackOrNotReadyCount: logs.length - predictedLogs.length,
        highRiskCount: predictedLogs.filter((l) => l.riskClass === 'ELEVATED_STRUGGLE_RISK').length,
        moderateRiskCount: predictedLogs.filter((l) => l.riskClass === 'MODERATE').length,
        lowRiskCount: predictedLogs.filter((l) => l.riskClass === 'LOW').length,
        resolvedOutcomeCount: resolvedLogs.length,
        resolvedAgreementRate:
          resolvedLogs.length > 0
            ? Number((agreementCount / resolvedLogs.length).toFixed(4))
            : null,
      },
    };
  }
}
