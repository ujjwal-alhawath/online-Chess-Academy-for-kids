export type BoardOrientation = 'white' | 'black';
export type PieceColor = 'w' | 'b';

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: string;
  rating: number;
}

export interface SocketGameMove {
  from: string;
  to: string;
  san: string;
  piece: string;
  promotion?: string;
  timeRemaining?: number;
}

export interface GameStatePayload {
  gameId: string;
  playerColor: BoardOrientation;
  currentFen: string;
  moves: Array<{
    moveNumber: number;
    from: string;
    to: string;
    piece: string;
    san: string;
    promotion?: string;
  }>;
  pgn: string;
  turn: PieceColor;
  status: string;
  terminationReason: string | null;
  whiteClock: number;
  blackClock: number;
  activePlayer: 'white' | 'black';
  opponentDisconnected?: boolean;
  graceSecondsRemaining?: number;
  whitePlayer: {
    id: string;
    username: string;
    rating?: number;
  };
  blackPlayer: {
    id: string;
    username: string;
    rating?: number;
  };
}

export interface MoveAcceptedPayload {
  gameId: string;
  move: SocketGameMove;
  fen: string;
  pgn: string;
  nextTurn: PieceColor;
  status: string;
  whiteClock: number;
  blackClock: number;
  activePlayer: 'white' | 'black';
}

export interface GameEndedPayload {
  gameId: string;
  result: 'WHITE_WON' | 'BLACK_WON' | 'DRAW';
  terminationReason: string;
  winner: 'white' | 'black' | 'draw';
  winnerId: string | null;
  whiteClock?: number;
  blackClock?: number;
}

export interface ClockPayload {
  whiteClock: number;
  blackClock: number;
  activePlayer: 'white' | 'black';
}

export interface MatchmakingFoundPayload {
  gameId: string;
  playerColor: BoardOrientation;
  opponent: {
    userId: string;
    username: string;
    rating: number;
  };
  game?: unknown;
}
