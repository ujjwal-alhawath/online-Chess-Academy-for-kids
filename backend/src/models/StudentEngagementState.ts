import { Schema, model, Document, Model, Types } from 'mongoose';

/**
 * Privacy-First Student Learning & Engagement Signal Model.
 * Represents non-clinical, temporary educational engagement signals derived
 * from learning activity or voluntary check-ins (zero raw biometrics).
 */

export const ENGAGEMENT_STATES = [
  'ENGAGED',
  'FOCUSED',
  'STRUGGLING',
  'FRUSTRATED',
  'DISENGAGED',
  'CONFIDENT',
  'NEUTRAL',
  'UNKNOWN',
] as const;

export type EngagementState = (typeof ENGAGEMENT_STATES)[number];

export const ENGAGEMENT_SOURCES = [
  'SELF_REFLECTION',
  'PUZZLE_BEHAVIOR',
  'GAME_BEHAVIOR',
  'LESSON_BEHAVIOR',
  'MODEL_PREDICTION',
  'TEACHER_OBSERVATION',
] as const;

export type EngagementSource = (typeof ENGAGEMENT_SOURCES)[number];

export interface IStudentEngagementState extends Document {
  studentId: Types.ObjectId;
  state: EngagementState;
  confidence: number;
  source: EngagementSource;
  observedAt: Date;
  sessionId: string;
  expiresAt: Date;
  retainUntil: Date;
  reason: string;
  features: Record<string, number | string | boolean | null>;
  createdAt: Date;
  updatedAt: Date;
}

const studentEngagementStateSchema = new Schema<IStudentEngagementState>(
  {
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: [true, 'Student profile reference is required'],
      index: true,
    },
    state: {
      type: String,
      enum: ENGAGEMENT_STATES,
      required: [true, 'Engagement state is required'],
      index: true,
    },
    confidence: {
      type: Number,
      required: true,
      min: [0, 'Confidence must be between 0 and 1'],
      max: [1, 'Confidence must be between 0 and 1'],
    },
    source: {
      type: String,
      enum: ENGAGEMENT_SOURCES,
      required: [true, 'Signal source is required'],
    },
    observedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    sessionId: {
      type: String,
      default: 'default',
      trim: true,
      maxlength: 80,
    },
    /**
     * Logical validity expiration for recommendation adaptation (temporal decay).
     */
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    /**
     * Retention bound so historical engagement records do not grow unboundedly (30 days default).
     */
    retainUntil: {
      type: Date,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
    reason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    features: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

studentEngagementStateSchema.index({ studentId: 1, observedAt: -1 });
studentEngagementStateSchema.index({ studentId: 1, state: 1, observedAt: -1 });
studentEngagementStateSchema.index({ retainUntil: 1 }, { expireAfterSeconds: 0 });

export const StudentEngagementState: Model<IStudentEngagementState> =
  model<IStudentEngagementState>('StudentEngagementState', studentEngagementStateSchema);
