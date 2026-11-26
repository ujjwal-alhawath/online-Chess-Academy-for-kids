import { Schema, model, Document, Model, Types } from 'mongoose';

export type TournamentStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type TournamentFormat = 'SINGLE_ELIMINATION';

export interface ITournament extends Document {
  name: string;
  description: string;
  organizerId: Types.ObjectId;
  createdBy: Types.ObjectId;
  format: TournamentFormat;
  registrationStartAt: Date;
  registrationEndAt: Date;
  startAt: Date;
  startDate: Date;
  endDate: Date;
  timeControl: string;
  status: TournamentStatus;
  maxParticipants: number;
  currentRound: number;
  totalRounds: number;
  winnerId: Types.ObjectId | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const tournamentSchema = new Schema<ITournament>(
  {
    name: {
      type: String,
      required: [true, 'Tournament name is required'],
      trim: true,
      minlength: [3, 'Tournament name must be at least 3 characters'],
      maxlength: [100, 'Tournament name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    organizerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Organizer reference is required'],
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator reference is required'],
      index: true,
    },
    format: {
      type: String,
      enum: {
        values: ['SINGLE_ELIMINATION'],
        message: '{VALUE} is not a valid tournament format',
      },
      default: 'SINGLE_ELIMINATION',
      required: true,
    },
    registrationStartAt: {
      type: Date,
      default: Date.now,
    },
    registrationEndAt: {
      type: Date,
      required: [true, 'Registration end date is required'],
    },
    startAt: {
      type: Date,
      required: [true, 'Start date is required'],
      index: true,
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
      index: true,
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
    },
    timeControl: {
      type: String,
      default: '10+0',
      required: [true, 'Time control is required (e.g. 10+0)'],
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: [
          'DRAFT',
          'REGISTRATION_OPEN',
          'REGISTRATION_CLOSED',
          'IN_PROGRESS',
          'COMPLETED',
          'CANCELLED',
        ],
        message: '{VALUE} is not a valid tournament status',
      },
      default: 'DRAFT',
      index: true,
    },
    maxParticipants: {
      type: Number,
      default: 16,
      min: [2, 'Tournament must allow at least 2 participants'],
      max: [256, 'Tournament participants cannot exceed 256'],
    },
    currentRound: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalRounds: {
      type: Number,
      default: 0,
      min: 0,
    },
    winnerId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      default: null,
      index: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Keep alias fields (createdBy <-> organizerId, startAt <-> startDate) synchronized
tournamentSchema.pre('validate', function (next) {
  if (this.createdBy && !this.organizerId) {
    this.organizerId = this.createdBy;
  } else if (this.organizerId && !this.createdBy) {
    this.createdBy = this.organizerId;
  }

  if (this.startAt && !this.startDate) {
    this.startDate = this.startAt;
  } else if (this.startDate && !this.startAt) {
    this.startAt = this.startDate;
  }

  if (!this.registrationEndAt && this.startAt) {
    this.registrationEndAt = this.startAt;
  }

  if (!this.endDate && this.startAt) {
    this.endDate = new Date(this.startAt.getTime() + 7 * 24 * 60 * 60 * 1000);
  }

  next();
});

export const Tournament: Model<ITournament> = model<ITournament>(
  'Tournament',
  tournamentSchema
);
