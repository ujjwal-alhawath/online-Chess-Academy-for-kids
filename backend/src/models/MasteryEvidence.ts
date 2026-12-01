import { Schema, model, Document, Model, Types } from 'mongoose';
import { SKILL_IDS, SkillId } from '../config/skills';
import { EvidenceSourceType } from './StudentSkillMastery';

export interface IMasteryEvidence extends Document {
  studentId: Types.ObjectId;
  skillId: SkillId;
  evidenceKey: string;
  sourceType: EvidenceSourceType;
  sourceId: string;
  delta: number;
  previousScore: number;
  newScore: number;
  summary: string;
  recordedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const masteryEvidenceSchema = new Schema<IMasteryEvidence>(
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
    },
    evidenceKey: {
      type: String,
      required: [true, 'Idempotency evidence key is required'],
      trim: true,
    },
    sourceType: {
      type: String,
      enum: ['PUZZLE_ATTEMPT', 'LESSON_PROGRESS', 'GAME_RESULT', 'TOURNAMENT_RESULT'],
      required: true,
    },
    sourceId: {
      type: String,
      required: true,
      trim: true,
    },
    delta: {
      type: Number,
      required: true,
    },
    previousScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    newScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    summary: {
      type: String,
      default: '',
      trim: true,
      maxlength: 250,
    },
    recordedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Atomic database idempotency guarantee per (studentId, skillId, evidenceKey)
masteryEvidenceSchema.index(
  { studentId: 1, skillId: 1, evidenceKey: 1 },
  { unique: true }
);
masteryEvidenceSchema.index({ studentId: 1, recordedAt: -1 });

export const MasteryEvidence: Model<IMasteryEvidence> = model<IMasteryEvidence>(
  'MasteryEvidence',
  masteryEvidenceSchema
);
