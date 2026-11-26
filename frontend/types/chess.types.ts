export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type BoardOrientation = 'white' | 'black';

export type GameStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'CHECKMATE'
  | 'STALEMATE'
  | 'DRAW'
  | 'RESIGNED'
  | 'ABANDONED';

export type AiDifficulty = 'BEGINNER' | 'EASY' | 'MEDIUM' | 'HARD' | 'ADVANCED';

export interface MoveHistoryItem {
  moveNumber: number;
  from: string;
  to: string;
  piece: string;
  san: string;
  promotion?: string;
}

export interface ChessGameState {
  gameId?: string;
  fen: string;
  pgn: string;
  turn: PieceColor;
  status: GameStatus;
  playerColor: BoardOrientation;
  selectedSquare: string | null;
  legalMoves: string[];
  lastMove?: {
    from: string;
    to: string;
    san: string;
  };
  inCheck: boolean;
  checkSquare: string | null;
}

export interface GameDTO {
  _id: string;
  whitePlayerId: { _id: string; username: string } | null;
  blackPlayerId: { _id: string; username: string } | null;
  whiteIsAI: boolean;
  blackIsAI: boolean;
  aiLevel: AiDifficulty | null;
  gameMode: 'AI' | 'MULTIPLAYER' | 'TOURNAMENT' | 'PRACTICE';
  tournamentId?: string | null;
  initialFen: string;
  currentFen: string;
  moves: MoveHistoryItem[];
  pgn: string;
  result: 'WHITE_WON' | 'BLACK_WON' | 'DRAW' | 'IN_PROGRESS';
  terminationReason: string | null;
  whiteTimeRemainingMs?: number;
  blackTimeRemainingMs?: number;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface CreateGamePayload {
  gameMode?: 'AI' | 'PRACTICE' | 'MULTIPLAYER';
  aiLevel?: AiDifficulty;
  playerColor?: 'white' | 'black' | 'random';
  timeControl?: {
    initialMinutes?: number;
    incrementSeconds?: number;
  };
}

export interface MakeMovePayload {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export interface MakeMoveResponse {
  success: boolean;
  message?: string;
  game: GameDTO;
  move: {
    san: string;
    from: string;
    to: string;
    piece: string;
    promotion?: string;
  };
  isTerminal: boolean;
  result: string;
}

export interface GameHistoryResponse {
  success: boolean;
  games: GameDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface MatchmakingOpponent {
  userId: string;
  username: string;
  rating: number;
}

export interface MultiplayerClockState {
  whiteClock: number;
  blackClock: number;
  activePlayer: 'white' | 'black';
}

export interface MultiplayerMoveAcceptedPayload {
  gameId: string;
  move: {
    from: string;
    to: string;
    san: string;
    piece: string;
    promotion?: string;
    timeRemaining?: number;
  };
  fen: string;
  pgn: string;
  nextTurn: PieceColor;
  status: string;
  whiteClock: number;
  blackClock: number;
  activePlayer: 'white' | 'black';
}

export interface MultiplayerGameEndedPayload {
  gameId: string;
  result: 'WHITE_WON' | 'BLACK_WON' | 'DRAW';
  terminationReason: string;
  winner: 'white' | 'black' | 'draw';
  winnerId: string | null;
  whiteClock?: number;
  blackClock?: number;
}

export interface MultiplayerGameStatePayload {
  gameId: string;
  playerColor: BoardOrientation;
  currentFen: string;
  moves: MoveHistoryItem[];
  pgn: string;
  turn: PieceColor;
  status: string;
  terminationReason?: string | null;
  whiteClock: number;
  blackClock: number;
  activePlayer: 'white' | 'black';
  opponentDisconnected?: boolean;
  graceSecondsRemaining?: number;
  whitePlayer: { id: string; username: string; rating?: number };
  blackPlayer: { id: string; username: string; rating?: number };
}


