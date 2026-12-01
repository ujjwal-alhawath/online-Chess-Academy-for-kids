import { Schema, model, Document, Model, Types } from 'mongoose';

/**
 * Lightweight ML Prediction & Drift Monitoring Log (Phase 12).
 * Stores derived non-PII telemetry only for calibration & drift detection.
 */

export type PredictionStatus =
  | 'PREDICTED'
  | 'INSUFFICIENT_DATA'
  | 'NOT_READY'
  | 'FALLBACK_UNAVAILABLE';

export type LearningRiskClass =
  | 'LOW'
  | 'MODERATE'
  | 'ELEVATED_STRUGGLE_RISK'
  | 'UNKNOWN';

export type ResolvedOutcome = 'PENDING' | 'SUCCEEDED' | 'STRUGGLED';

export interface IModelPredictionLog extends Document {
  studentId: Types.ObjectId;
  modelVersion: string;
  featureVersion: string;
  predictionStatus: PredictionStatus;
  riskClass: LearningRiskClass;
  probability: number | null;
  thresholdUsed: number;
  targetContentType: 'LESSON' | 'PUZZLE' | 'GENERAL';
  targetContentId: string | null;
  actualOutcome: ResolvedOutcome;
  topFactorNames: string[];
  predictedAt: Date;
  resolvedAt: Date | null;
  retainUntil: Date;
  createdAt: Date;
  updatedAt: Date;
}

const modelPredictionLogSchema = new Schema<IModelPredictionLog>(
  {
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true,
      index: true,
    },
    modelVersion: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    featureVersion: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    predictionStatus: {
      type: String,
      enum: ['PREDICTED', 'INSUFFICIENT_DATA', 'NOT_READY', 'FALLBACK_UNAVAILABLE'],
      required: true,
    },
    riskClass: {
      type: String,
      enum: ['LOW', 'MODERATE', 'ELEVATED_STRUGGLE_RISK', 'UNKNOWN'],
      required: true,
    },
    probability: {
      type: Number,
      default: null,
      min: 0,
      max: 1,
    },
    thresholdUsed: {
      type: Number,
      default: 0.7,
      min: 0,
      max: 1,
    },
    targetContentType: {
      type: String,
      enum: ['LESSON', 'PUZZLE', 'GENERAL'],
      default: 'GENERAL',
    },
    targetContentId: {
      type: String,
      default: null,
    },
    actualOutcome: {
      type: String,
      enum: ['PENDING', 'SUCCEEDED', 'STRUGGLED'],
      default: 'PENDING',
      index: true,
    },
    topFactorNames: {
      type: [String],
      default: [],
    },
    predictedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    retainUntil: {
      type: Date,
      default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    },
  },
  {
    timestamps: true,
  }
);

modelPredictionLogSchema.index({ modelVersion: 1, actualOutcome: 1, predictedAt: -1 });
modelPredictionLogSchema.index({ studentId: 1, predictedAt: -1 });
modelPredictionLogSchema.index({ retainUntil: 1 }, { expireAfterSeconds: 0 });

export const ModelPredictionLog: Model<IModelPredictionLog> = model<IModelPredictionLog>(
  'ModelPredictionLog',
  modelPredictionLogSchema
);
