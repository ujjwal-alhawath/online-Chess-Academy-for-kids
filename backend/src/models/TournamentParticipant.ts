import { Schema, model, Document, Model, Types } from 'mongoose';

export type ParticipantTournamentStatus =
  | 'REGISTERED'
  | 'ACTIVE'
  | 'ELIMINATED'
  | 'CHAMPION';

export interface ITournamentParticipant extends Document {
  tournamentId: Types.ObjectId;
  studentId: Types.ObjectId;
  userId?: Types.ObjectId;
  seed: number | null;
  score: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  eliminatedInRound: number | null;
  status: ParticipantTournamentStatus;
  rank: number | null;
  tiebreak: number;
  joinedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const tournamentParticipantSchema = new Schema<ITournamentParticipant>(
  {
    tournamentId: {
      type: Schema.Types.ObjectId,
      ref: 'Tournament',
      required: [true, 'Tournament reference is required'],
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: [true, 'Student profile reference is required'],
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    seed: {
      type: Number,
      default: null,
    },
    score: {
      type: Number,
      default: 0,
      min: [0, 'Tournament score cannot be negative'],
    },
    matchesPlayed: {
      type: Number,
      default: 0,
      min: 0,
    },
    wins: {
      type: Number,
      default: 0,
      min: 0,
    },
    losses: {
      type: Number,
      default: 0,
      min: 0,
    },
    eliminatedInRound: {
      type: Number,
      default: null,
    },
    status: {
      type: String,
      enum: ['REGISTERED', 'ACTIVE', 'ELIMINATED', 'CHAMPION'],
      default: 'REGISTERED',
    },
    rank: {
      type: Number,
      default: null,
    },
    tiebreak: {
      type: Number,
      default: 0,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate participant registrations in the same tournament
tournamentParticipantSchema.index(
  { tournamentId: 1, studentId: 1 },
  { unique: true }
);

// Ranking sort index
tournamentParticipantSchema.index({ tournamentId: 1, score: -1, tiebreak: -1 });

export const TournamentParticipant: Model<ITournamentParticipant> =
  model<ITournamentParticipant>(
    'TournamentParticipant',
    tournamentParticipantSchema
  );
