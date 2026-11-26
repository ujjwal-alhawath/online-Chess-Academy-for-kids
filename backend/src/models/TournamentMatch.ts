import { Schema, model, Document, Model, Types } from 'mongoose';

export type TournamentMatchStatus =
  | 'PENDING'
  | 'READY'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'BYE';

export interface ITournamentMatch extends Document {
  tournamentId: Types.ObjectId;
  round: number;
  matchNumber: number;
  player1Id: Types.ObjectId | null;
  player2Id: Types.ObjectId | null;
  whitePlayerId: Types.ObjectId | null;
  blackPlayerId: Types.ObjectId | null;
  gameId: Types.ObjectId | null;
  winnerId: Types.ObjectId | null;
  nextMatchId: Types.ObjectId | null;
  nextMatchSlot: 1 | 2 | null;
  result: string;
  status: TournamentMatchStatus;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const tournamentMatchSchema = new Schema<ITournamentMatch>(
  {
    tournamentId: {
      type: Schema.Types.ObjectId,
      ref: 'Tournament',
      required: [true, 'Tournament reference is required'],
      index: true,
    },
    round: {
      type: Number,
      required: [true, 'Tournament round number is required'],
      min: [1, 'Round must be at least 1'],
    },
    matchNumber: {
      type: Number,
      required: [true, 'Match number is required'],
      min: [1, 'Match number must be at least 1'],
    },
    player1Id: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      default: null,
    },
    player2Id: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      default: null,
    },
    whitePlayerId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      default: null,
    },
    blackPlayerId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      default: null,
    },
    gameId: {
      type: Schema.Types.ObjectId,
      ref: 'Game',
      default: null,
      index: true,
    },
    winnerId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      default: null,
    },
    nextMatchId: {
      type: Schema.Types.ObjectId,
      ref: 'TournamentMatch',
      default: null,
      index: true,
    },
    nextMatchSlot: {
      type: Number,
      enum: [1, 2, null],
      default: null,
    },
    result: {
      type: String,
      default: '*',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: ['PENDING', 'READY', 'IN_PROGRESS', 'COMPLETED', 'BYE'],
        message: '{VALUE} is not a valid match status',
      },
      default: 'PENDING',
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

// Keep player1Id/whitePlayerId and player2Id/blackPlayerId aligned when set
tournamentMatchSchema.pre('validate', function (next) {
  if (this.player1Id && !this.whitePlayerId) {
    this.whitePlayerId = this.player1Id;
  } else if (this.whitePlayerId && !this.player1Id) {
    this.player1Id = this.whitePlayerId;
  }

  if (this.player2Id && !this.blackPlayerId) {
    this.blackPlayerId = this.player2Id;
  } else if (this.blackPlayerId && !this.player2Id) {
    this.player2Id = this.blackPlayerId;
  }

  next();
});

// Compound indexes for querying round pairings and preventing duplicate round/match slots
tournamentMatchSchema.index({ tournamentId: 1, round: 1 });
tournamentMatchSchema.index(
  { tournamentId: 1, round: 1, matchNumber: 1 },
  { unique: true }
);

export const TournamentMatch: Model<ITournamentMatch> = model<ITournamentMatch>(
  'TournamentMatch',
  tournamentMatchSchema
);
