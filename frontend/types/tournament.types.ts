export type TournamentStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type TournamentMatchStatus =
  | 'PENDING'
  | 'READY'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'BYE';

export interface TournamentPlayerSummary {
  studentId: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  chessRating: number;
}

export interface TournamentDTO {
  _id: string;
  name: string;
  description: string;
  format: 'SINGLE_ELIMINATION';
  status: TournamentStatus;
  timeControl: string;
  maxParticipants: number;
  participantCount?: number;
  registrationStartAt: string;
  registrationEndAt: string;
  startAt: string;
  currentRound: number;
  totalRounds: number;
  winnerId: string | null;
  winner?: TournamentPlayerSummary | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TournamentParticipantDTO {
  _id: string;
  tournamentId: string;
  seed: number | null;
  status: 'REGISTERED' | 'ACTIVE' | 'ELIMINATED' | 'CHAMPION';
  wins: number;
  losses: number;
  matchesPlayed: number;
  rank: number | null;
  joinedAt: string;
  player: TournamentPlayerSummary | null;
}

export interface TournamentMatchDTO {
  _id: string;
  tournamentId: string;
  round: number;
  matchNumber: number;
  gameId: string | null;
  result: string;
  status: TournamentMatchStatus;
  nextMatchId: string | null;
  nextMatchSlot: 1 | 2 | null;
  completedAt: string | null;
  player1: TournamentPlayerSummary | null;
  player2: TournamentPlayerSummary | null;
  winner: TournamentPlayerSummary | null;
}

export interface TournamentBracketRound {
  round: number;
  label: string;
  matches: TournamentMatchDTO[];
}

export interface TournamentBracketDTO {
  tournamentId: string;
  name: string;
  status: TournamentStatus;
  format: 'SINGLE_ELIMINATION';
  currentRound: number;
  totalRounds: number;
  winner: TournamentPlayerSummary | null;
  rounds: TournamentBracketRound[];
}

export interface TournamentStandingRow {
  rank: number;
  studentId: string;
  player: TournamentPlayerSummary | null;
  seed: number | null;
  matches: number;
  wins: number;
  losses: number;
  eliminatedInRound: number | null;
  status: 'REGISTERED' | 'ACTIVE' | 'ELIMINATED' | 'CHAMPION';
}

export interface CreateTournamentPayload {
  name: string;
  description?: string;
  maxParticipants?: number;
  timeControl?: string;
  status?: 'DRAFT' | 'REGISTRATION_OPEN';
  registrationEndAt?: string;
  startAt?: string;
}
