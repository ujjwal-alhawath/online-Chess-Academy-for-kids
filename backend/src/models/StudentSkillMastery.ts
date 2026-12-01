import { Schema, model, Document, Model, Types } from 'mongoose';
import { SKILL_IDS, SkillId } from '../config/skills';

export type EvidenceSourceType =
  | 'PUZZLE_ATTEMPT'
  | 'LESSON_PROGRESS'
  | 'GAME_RESULT'
  | 'TOURNAMENT_RESULT';

export type PerformanceOutcome = 'POSITIVE' | 'MIXED' | 'NEGATIVE';

export interface IRecentSkillPerformance {
  evidenceKey: string;
  sourceType: EvidenceSourceType;
  outcome: PerformanceOutcome;
  scoreDelta: number;
  resultingScore: number;
  mistakes: number;
  hintsUsed: number;
  difficulty: number;
  recordedAt: Date;
}

export interface IStudentSkillMastery extends Document {
  studentId: Types.ObjectId;
  skillId: SkillId;
  masteryScore: number;
  confidence: number;
  evidenceCount: number;
  successCount: number;
  failureCount: number;
  totalMistakes: number;
  totalHintsUsed: number;
  lastEvaluatedAt: Date | null;
  lastPracticedAt: Date | null;
  recentPerformance: IRecentSkillPerformance[];
  createdAt: Date;
  updatedAt: Date;
}

const recentSkillPerformanceSchema = new Schema<IRecentSkillPerformance>(
  {
    evidenceKey: { type: String, required: true, trim: true },
    sourceType: {
      type: String,
      enum: ['PUZZLE_ATTEMPT', 'LESSON_PROGRESS', 'GAME_RESULT', 'TOURNAMENT_RESULT'],
      required: true,
    },
    outcome: {
      type: String,
      enum: ['POSITIVE', 'MIXED', 'NEGATIVE'],
      required: true,
    },
    scoreDelta: { type: Number, required: true },
    resultingScore: { type: Number, required: true, min: 0, max: 100 },
    mistakes: { type: Number, default: 0, min: 0 },
    hintsUsed: { type: Number, default: 0, min: 0 },
    difficulty: { type: Number, default: 700, min: 0 },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const studentSkillMasterySchema = new Schema<IStudentSkillMastery>(
  {
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: [true, 'Student profile reference is required'],
      index: true,
    },
    skillId: {
      type: String,
      enum: SKILL_IDS,
      required: [true, 'Skill ID is required'],
      index: true,
    },
    /**
     * Neutral Bayesian-like prior = 50/100 before evidence accumulates.
     * Confidence = 0 signals unassessed prior vs evaluated mastery.
     */
    masteryScore: {
      type: Number,
      default: 50,
      min: [0, 'Mastery score cannot be negative'],
      max: [100, 'Mastery score cannot exceed 100'],
    },
    confidence: {
      type: Number,
      default: 0,
      min: [0, 'Confidence cannot be negative'],
      max: [1, 'Confidence cannot exceed 1'],
    },
    evidenceCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    successCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    failureCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalMistakes: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalHintsUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastEvaluatedAt: {
      type: Date,
      default: null,
    },
    lastPracticedAt: {
      type: Date,
      default: null,
    },
    recentPerformance: {
      type: [recentSkillPerformanceSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate skill mastery rows per student and support weakness sorting
studentSkillMasterySchema.index({ studentId: 1, skillId: 1 }, { unique: true });
studentSkillMasterySchema.index({ studentId: 1, masteryScore: 1 });

export const StudentSkillMastery: Model<IStudentSkillMastery> = model<IStudentSkillMastery>(
  'StudentSkillMastery',
  studentSkillMasterySchema
);
