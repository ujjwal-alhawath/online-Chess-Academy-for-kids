import { Server, Socket } from 'socket.io';
import { Chess } from 'chess.js';
import { Types } from 'mongoose';
import { Game, IGame, User } from '../models';
import { GameService } from '../services/game.service';
import {
  GameStatePayload,
  MoveAcceptedPayload,
  GameEndedPayload,
} from '../types/socket.types';

export interface ActiveRoomState {
  gameId: string;
  whitePlayerId: string;
  blackPlayerId: string;
  whiteUsername: string;
  blackUsername: string;
  whiteSocketId: string | null;
  blackSocketId: string | null;
  whiteRemainingMs: number;
  blackRemainingMs: number;
  activeColor: 'w' | 'b';
  lastMoveTimestamp: number;
  clockInterval: NodeJS.Timeout | null;
  disconnectGraceTimer: NodeJS.Timeout | null;
  disconnectedUserId: string | null;
  disconnectStartedAt: number | null;
  status: 'IN_PROGRESS' | 'WHITE_WON' | 'BLACK_WON' | 'DRAW';
  rematchOfferFrom: string | null;
  rematchGameId: string | null;
  isCreatingRematch: boolean;
}

const DEFAULT_GRACE_PERIOD_MS = 30000;

export class GameRoomManager {
  private static rooms: Map<string, ActiveRoomState> = new Map();
  private static gameLocks: Map<string, Promise<void>> = new Map();
  private static gracePeriodMs: number = DEFAULT_GRACE_PERIOD_MS;

  /**
   * Configure disconnect grace period (defaults to 30000ms; overridable in automated tests)
   */
  static setGracePeriodMs(ms: number): void {
    this.gracePeriodMs = Math.max(50, ms);
  }

  static getGracePeriodMs(): number {
    return this.gracePeriodMs;
  }

  /**
   * Per-game async mutex preventing concurrent move/resign/timeout/rematch race conditions
   */
  private static async runWithGameLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.gameLocks.get(gameId) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => current);
    this.gameLocks.set(gameId, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.gameLocks.get(gameId) === chained) {
        this.gameLocks.delete(gameId);
      }
    }
  }

  /**
   * Compute live authoritative remaining clocks without mutating state
   */
  private static getLiveClocks(room: ActiveRoomState): {
    whiteClock: number;
    blackClock: number;
  } {
    if (room.status !== 'IN_PROGRESS') {
      return {
        whiteClock: room.whiteRemainingMs,
        blackClock: room.blackRemainingMs,
      };
    }

    const elapsed = Math.max(0, Date.now() - room.lastMoveTimestamp);
    return {
      whiteClock:
        room.activeColor === 'w'
          ? Math.max(0, room.whiteRemainingMs - elapsed)
          : room.whiteRemainingMs,
      blackClock:
        room.activeColor === 'b'
          ? Math.max(0, room.blackRemainingMs - elapsed)
          : room.blackRemainingMs,
    };
  }

  /**
   * Map GameService error codes to safe client-facing reasons
   */
  private static mapMoveRejectionReason(err: unknown): string {
    const code = (err as { code?: string })?.code;
    switch (code) {
      case 'INVALID_GAME':
        return 'Invalid game';
      case 'GAME_FINISHED':
        return 'Game already finished';
      case 'NOT_PARTICIPANT':
        return 'You are not a participant';
      case 'NOT_YOUR_TURN':
        return 'Not your turn';
      case 'ILLEGAL_MOVE':
        return 'Illegal move';
      default:
        return err instanceof Error ? err.message : 'Illegal move';
    }
  }

  /**
   * Return or initialize an active game room in memory
   */
  static getOrCreateRoom(
    game: IGame,
    whiteUsername: string = 'White Player',
    blackUsername: string = 'Black Player'
  ): ActiveRoomState {
    const gameId = game._id.toString();
    const existing = this.rooms.get(gameId);
    if (existing) {
      if (whiteUsername !== 'White Player' && whiteUsername !== 'Opponent') {
        existing.whiteUsername = whiteUsername;
      }
      if (blackUsername !== 'Black Player' && blackUsername !== 'Opponent') {
        existing.blackUsername = blackUsername;
      }
      return existing;
    }

    const chess = new Chess(game.currentFen);
    const turn = chess.turn();

    const room: ActiveRoomState = {
      gameId,
      whitePlayerId: game.whitePlayerId ? game.whitePlayerId.toString() : '',
      blackPlayerId: game.blackPlayerId ? game.blackPlayerId.toString() : '',
      whiteUsername,
      blackUsername,
      whiteSocketId: null,
      blackSocketId: null,
      whiteRemainingMs: game.whiteTimeRemainingMs ?? 600000,
      blackRemainingMs: game.blackTimeRemainingMs ?? 600000,
      activeColor: turn,
      lastMoveTimestamp: Date.now(),
      clockInterval: null,
      disconnectGraceTimer: null,
      disconnectedUserId: null,
      disconnectStartedAt: null,
      status: game.result as ActiveRoomState['status'],
      rematchOfferFrom: null,
      rematchGameId: null,
      isCreatingRematch: false,
    };

    this.rooms.set(gameId, room);
    return room;
  }

  /**
   * Hydrate room from Game document and resolve real usernames from User collection
   */
  static async ensureRoomWithUsernames(game: IGame): Promise<ActiveRoomState> {
    const gameId = game._id.toString();
    const existing = this.rooms.get(gameId);
    if (
      existing &&
      existing.whiteUsername !== 'White Player' &&
      existing.whiteUsername !== 'Opponent' &&
      existing.blackUsername !== 'Black Player' &&
      existing.blackUsername !== 'Opponent'
    ) {
      return existing;
    }

    const ids = [game.whitePlayerId, game.blackPlayerId].filter(
      (id): id is Types.ObjectId => Boolean(id)
    );
    const users = ids.length > 0 ? await User.find({ _id: { $in: ids } }).select('username') : [];
    const nameMap = new Map<string, string>(users.map((u) => [u._id.toString(), u.username]));

    const whiteName = game.whitePlayerId
      ? nameMap.get(game.whitePlayerId.toString()) || 'White Player'
      : 'White Player';
    const blackName = game.blackPlayerId
      ? nameMap.get(game.blackPlayerId.toString()) || 'Black Player'
      : 'Black Player';

    return this.getOrCreateRoom(game, whiteName, blackName);
  }

  static getRoom(gameId: string): ActiveRoomState | undefined {
    return this.rooms.get(gameId);
  }

  /**
   * Start 1-second server-authoritative clock ticker for the room
   */
  static startClockTicker(gameId: string, io: Server): void {
    const room = this.rooms.get(gameId);
    if (!room || room.clockInterval || room.status !== 'IN_PROGRESS') {
      return;
    }

    room.lastMoveTimestamp = Date.now();
    room.clockInterval = setInterval(() => {
      if (room.status !== 'IN_PROGRESS') {
        this.stopClockTicker(gameId);
        return;
      }

      const { whiteClock, blackClock } = this.getLiveClocks(room);

      io.to(`game:${gameId}`).emit('game:clock', {
        whiteClock,
        blackClock,
        activePlayer: room.activeColor === 'w' ? 'white' : 'black',
      });

      if (whiteClock <= 0 || blackClock <= 0) {
        this.stopClockTicker(gameId);
        const winnerResult = whiteClock <= 0 ? 'BLACK_WON' : 'WHITE_WON';
        void this.handleGameEnd(gameId, winnerResult, 'TIMEOUT', io);
      }
    }, 1000);
  }

  /**
   * Stop clock ticker for the room
   */
  static stopClockTicker(gameId: string): void {
    const room = this.rooms.get(gameId);
    if (room?.clockInterval) {
      clearInterval(room.clockInterval);
      room.clockInterval = null;
    }
  }

  /**
   * Connect / Reconnect socket to room (syncs usernames, clocks, and clears disconnect timer)
   */
  static handleJoinRoom(
    game: IGame,
    socket: Socket,
    io: Server
  ): { authorized: boolean; error?: string; state?: GameStatePayload } {
    const user = socket.data.user;
    if (!user) {
      return { authorized: false, error: 'Unauthenticated socket' };
    }

    if (game.gameMode !== 'MULTIPLAYER' && game.gameMode !== 'TOURNAMENT') {
      return { authorized: false, error: 'Game is not a multiplayer match' };
    }

    const whiteId = game.whitePlayerId ? game.whitePlayerId.toString() : '';
    const blackId = game.blackPlayerId ? game.blackPlayerId.toString() : '';

    const isWhite = user.id === whiteId;
    const isBlack = user.id === blackId;

    if (!isWhite && !isBlack) {
      return { authorized: false, error: 'You are not a participant in this game' };
    }

    const gameId = game._id.toString();
    const room = this.getOrCreateRoom(
      game,
      isWhite ? user.username : 'White Player',
      isBlack ? user.username : 'Black Player'
    );

    if (isWhite) {
      room.whiteSocketId = socket.id;
      room.whiteUsername = user.username;
    } else {
      room.blackSocketId = socket.id;
      room.blackUsername = user.username;
    }

    socket.join(`game:${gameId}`);

    // If this player was disconnected and is reconnecting within grace period
    if (room.disconnectGraceTimer && room.disconnectedUserId === user.id) {
      clearTimeout(room.disconnectGraceTimer);
      room.disconnectGraceTimer = null;
      room.disconnectedUserId = null;
      room.disconnectStartedAt = null;

      io.to(`game:${gameId}`).emit('game:reconnected', { userId: user.id });
    }

    // Start clock if game is active and not already running
    if (game.result === 'IN_PROGRESS' && !room.clockInterval) {
      this.startClockTicker(gameId, io);
    }

    const chess = new Chess(game.currentFen);
    const turn = chess.turn();
    const { whiteClock, blackClock } = this.getLiveClocks(room);

    const opponentIsDisconnected = Boolean(
      room.disconnectedUserId && room.disconnectedUserId !== user.id && room.disconnectStartedAt
    );
    const graceSecondsRemaining = opponentIsDisconnected && room.disconnectStartedAt
      ? Math.max(
          0,
          Math.ceil((this.gracePeriodMs - (Date.now() - room.disconnectStartedAt)) / 1000)
        )
      : 0;

    const statePayload: GameStatePayload = {
      gameId,
      playerColor: isWhite ? 'white' : 'black',
      currentFen: game.currentFen,
      moves: game.moves,
      pgn: game.pgn,
      turn,
      status: game.result,
      terminationReason: game.terminationReason,
      whiteClock,
      blackClock,
      activePlayer: room.activeColor === 'w' ? 'white' : 'black',
      opponentDisconnected: opponentIsDisconnected,
      graceSecondsRemaining,
      whitePlayer: {
        id: whiteId,
        username: room.whiteUsername,
      },
      blackPlayer: {
        id: blackId,
        username: room.blackUsername,
      },
    };

    return { authorized: true, state: statePayload };
  }

  /**
   * Server-authoritative move validation, execution via Phase 5 GameService, and state broadcast
   */
  static async handleMove(
    gameId: string,
    moveData: { from?: unknown; to?: unknown; promotion?: unknown },
    socket: Socket,
    io: Server
  ): Promise<void> {
    const user = socket.data.user;
    if (!user) {
      socket.emit('game:moveRejected', { reason: 'Unauthenticated move submission' });
      return;
    }

    if (!Types.ObjectId.isValid(gameId)) {
      socket.emit('game:moveRejected', { reason: 'Invalid game' });
      return;
    }

    if (typeof moveData?.from !== 'string' || typeof moveData?.to !== 'string') {
      socket.emit('game:moveRejected', { reason: 'Illegal move' });
      return;
    }

    const validPromotions = new Set(['q', 'r', 'b', 'n']);
    const promotion =
      typeof moveData.promotion === 'string' && validPromotions.has(moveData.promotion)
        ? (moveData.promotion as 'q' | 'r' | 'b' | 'n')
        : undefined;

    await this.runWithGameLock(gameId, async () => {
      const existingGame = await Game.findById(gameId);
      if (!existingGame) {
        socket.emit('game:moveRejected', { reason: 'Invalid game' });
        return;
      }

      if (existingGame.gameMode !== 'MULTIPLAYER' && existingGame.gameMode !== 'TOURNAMENT') {
        socket.emit('game:moveRejected', { reason: 'Invalid game' });
        return;
      }

      const room = await this.ensureRoomWithUsernames(existingGame);

      // Verify timeout hasn't already occurred before executing move
      if (existingGame.result === 'IN_PROGRESS') {
        const liveClocks = this.getLiveClocks(room);
        if (
          (room.activeColor === 'w' && liveClocks.whiteClock <= 0) ||
          (room.activeColor === 'b' && liveClocks.blackClock <= 0)
        ) {
          const winnerResult = liveClocks.whiteClock <= 0 ? 'BLACK_WON' : 'WHITE_WON';
          await this.finalizeGameEndLocked(gameId, winnerResult, 'TIMEOUT', io);
          socket.emit('game:moveRejected', { reason: 'Game already finished' });
          return;
        }
      }

      const now = Date.now();
      const elapsed = existingGame.result === 'IN_PROGRESS' ? Math.max(0, now - room.lastMoveTimestamp) : 0;
      const prospectiveWhiteMs =
        room.activeColor === 'w'
          ? Math.max(0, room.whiteRemainingMs - elapsed)
          : room.whiteRemainingMs;
      const prospectiveBlackMs =
        room.activeColor === 'b'
          ? Math.max(0, room.blackRemainingMs - elapsed)
          : room.blackRemainingMs;
      const moveTimeRemaining =
        room.activeColor === 'w' ? prospectiveWhiteMs : prospectiveBlackMs;

      let result;
      try {
        // Delegate authoritative chess rules, FEN/PGN update, persistence & XP to Phase 5 GameService
        result = await GameService.makeMove({
          gameId,
          userId: user.id,
          from: moveData.from as string,
          to: moveData.to as string,
          promotion,
          timeRemaining: moveTimeRemaining,
          whiteTimeRemainingMs: prospectiveWhiteMs,
          blackTimeRemainingMs: prospectiveBlackMs,
        });
      } catch (err) {
        socket.emit('game:moveRejected', { reason: this.mapMoveRejectionReason(err) });
        return;
      }

      // Commit authoritative clock switch ONLY after GameService accepted the move
      room.whiteRemainingMs = prospectiveWhiteMs;
      room.blackRemainingMs = prospectiveBlackMs;
      room.activeColor = result.nextTurn;
      room.lastMoveTimestamp = now;

      if (result.isTerminal && result.game.result !== 'IN_PROGRESS') {
        room.status = result.game.result as ActiveRoomState['status'];
        this.stopClockTicker(gameId);
        if (room.disconnectGraceTimer) {
          clearTimeout(room.disconnectGraceTimer);
          room.disconnectGraceTimer = null;
          room.disconnectedUserId = null;
          room.disconnectStartedAt = null;
        }

        this.emitGameEnded(
          gameId,
          result.game.result as 'WHITE_WON' | 'BLACK_WON' | 'DRAW',
          result.game.terminationReason || 'CHECKMATE',
          result.game,
          room,
          io
        );
      } else {
        const moveAcceptedPayload: MoveAcceptedPayload = {
          gameId,
          move: {
            from: result.move.from,
            to: result.move.to,
            san: result.move.san,
            piece: result.move.piece,
            promotion: result.move.promotion,
            timeRemaining: moveTimeRemaining,
          },
          fen: result.game.currentFen,
          pgn: result.game.pgn,
          nextTurn: room.activeColor,
          status: result.game.result,
          whiteClock: room.whiteRemainingMs,
          blackClock: room.blackRemainingMs,
          activePlayer: room.activeColor === 'w' ? 'white' : 'black',
        };

        io.to(`game:${gameId}`).emit('game:moveAccepted', moveAcceptedPayload);
        io.to(`game:${gameId}`).emit('game:clock', {
          whiteClock: room.whiteRemainingMs,
          blackClock: room.blackRemainingMs,
          activePlayer: room.activeColor === 'w' ? 'white' : 'black',
        });
      }
    });
  }

  /**
   * Resignation handler
   */
  static async handleResign(gameId: string, socket: Socket, io: Server): Promise<void> {
    const user = socket.data.user;
    if (!user) {
      socket.emit('game:error', { message: 'Authentication required' });
      return;
    }

    if (!Types.ObjectId.isValid(gameId)) {
      socket.emit('game:error', { message: 'Invalid game' });
      return;
    }

    await this.runWithGameLock(gameId, async () => {
      const game = await Game.findById(gameId);
      if (!game) {
        socket.emit('game:error', { message: 'Game not found' });
        return;
      }

      if (game.result !== 'IN_PROGRESS') {
        socket.emit('game:error', { message: 'Game already finished' });
        return;
      }

      const whiteId = game.whitePlayerId?.toString();
      const blackId = game.blackPlayerId?.toString();

      if (user.id !== whiteId && user.id !== blackId) {
        socket.emit('game:error', { message: 'You are not a participant in this game' });
        return;
      }

      const result = user.id === whiteId ? 'BLACK_WON' : 'WHITE_WON';
      await this.finalizeGameEndLocked(gameId, result, 'RESIGNATION', io);
    });
  }

  /**
   * Conclude game with authoritative result, persist in DB, trigger gamification, and broadcast
   */
  static async handleGameEnd(
    gameId: string,
    result: 'WHITE_WON' | 'BLACK_WON' | 'DRAW',
    terminationReason: string,
    io: Server
  ): Promise<void> {
    await this.runWithGameLock(gameId, async () => {
      await this.finalizeGameEndLocked(gameId, result, terminationReason, io);
    });
  }

  /**
   * Internal game-end finalizer (must be called under per-game lock)
   */
  private static async finalizeGameEndLocked(
    gameId: string,
    result: 'WHITE_WON' | 'BLACK_WON' | 'DRAW',
    terminationReason: string,
    io: Server
  ): Promise<void> {
    const room = this.rooms.get(gameId);
    if (room) {
      // Snapshot active player's final remaining clock before stopping
      if (room.status === 'IN_PROGRESS') {
        const live = this.getLiveClocks(room);
        room.whiteRemainingMs = live.whiteClock;
        room.blackRemainingMs = live.blackClock;
      }
      room.status = result;
      this.stopClockTicker(gameId);
      if (room.disconnectGraceTimer) {
        clearTimeout(room.disconnectGraceTimer);
        room.disconnectGraceTimer = null;
        room.disconnectedUserId = null;
        room.disconnectStartedAt = null;
      }
    }

    const game = await Game.findById(gameId);
    if (!game) return;

    if (game.result === 'IN_PROGRESS') {
      game.result = result;
      game.terminationReason = terminationReason as IGame['terminationReason'];
      game.completedAt = new Date();
      if (room) {
        game.whiteTimeRemainingMs = room.whiteRemainingMs;
        game.blackTimeRemainingMs = room.blackRemainingMs;
      }
      await game.save();

      await GameService.handleMultiplayerRewards(game);
      if (game.tournamentId) {
        const { TournamentService } = await import('../services/tournament.service');
        await TournamentService.handleGameCompleted(game);
      }
    }

    this.emitGameEnded(
      gameId,
      game.result as 'WHITE_WON' | 'BLACK_WON' | 'DRAW',
      game.terminationReason || terminationReason,
      game,
      room,
      io
    );
  }

  private static emitGameEnded(
    gameId: string,
    result: 'WHITE_WON' | 'BLACK_WON' | 'DRAW',
    terminationReason: string,
    game: IGame | null,
    room: ActiveRoomState | undefined,
    io: Server
  ): void {
    const winnerId =
      result === 'WHITE_WON'
        ? game?.whitePlayerId?.toString() || room?.whitePlayerId || null
        : result === 'BLACK_WON'
        ? game?.blackPlayerId?.toString() || room?.blackPlayerId || null
        : null;

    const winnerColor = result === 'WHITE_WON' ? 'white' : result === 'BLACK_WON' ? 'black' : 'draw';

    const endedPayload: GameEndedPayload = {
      gameId,
      result,
      terminationReason,
      winner: winnerColor,
      winnerId,
      whiteClock: room?.whiteRemainingMs ?? game?.whiteTimeRemainingMs,
      blackClock: room?.blackRemainingMs ?? game?.blackTimeRemainingMs,
    };

    io.to(`game:${gameId}`).emit('game:ended', endedPayload);
  }

  /**
   * Handle socket disconnection: initiate grace period for active games
   */
  static handleDisconnect(socket: Socket, io: Server): void {
    const userId = socket.data?.user?.id;
    if (!userId) return;

    for (const [gameId, room] of this.rooms.entries()) {
      if (room.status !== 'IN_PROGRESS') continue;

      const isActiveWhiteSocket = room.whitePlayerId === userId && room.whiteSocketId === socket.id;
      const isActiveBlackSocket = room.blackPlayerId === userId && room.blackSocketId === socket.id;

      if (!isActiveWhiteSocket && !isActiveBlackSocket) continue;

      if (isActiveWhiteSocket) room.whiteSocketId = null;
      if (isActiveBlackSocket) room.blackSocketId = null;

      if (!room.disconnectGraceTimer) {
        const graceSeconds = Math.ceil(this.gracePeriodMs / 1000);
        room.disconnectedUserId = userId;
        room.disconnectStartedAt = Date.now();

        io.to(`game:${gameId}`).emit('game:opponentDisconnected', {
          disconnectedUserId: userId,
          gracePeriodSeconds: graceSeconds,
        });

        room.disconnectGraceTimer = setTimeout(() => {
          const winnerResult = userId === room.whitePlayerId ? 'BLACK_WON' : 'WHITE_WON';
          void GameRoomManager.handleGameEnd(gameId, winnerResult, 'ABANDONED', io);
        }, this.gracePeriodMs);
      }
    }
  }

  /**
   * Rematch request from a participant (supports DB hydration & prevents duplicate rematches)
   */
  static async handleRematchRequest(gameId: string, socket: Socket): Promise<void> {
    const user = socket.data.user;
    if (!user || !Types.ObjectId.isValid(gameId)) return;

    const game = await Game.findById(gameId);
    if (!game || (game.gameMode !== 'MULTIPLAYER' && game.gameMode !== 'TOURNAMENT') || game.result === 'IN_PROGRESS') return;

    if (game.tournamentId) {
      socket.emit('game:error', { message: 'Completed tournament matches cannot be replayed' });
      return;
    }

    const room = await this.ensureRoomWithUsernames(game);
    if (user.id !== room.whitePlayerId && user.id !== room.blackPlayerId) {
      return;
    }

    // If a rematch was already created from this game, do not allow another rematch request
    if (room.rematchGameId) {
      socket.emit('rematch:created', { newGameId: room.rematchGameId });
      return;
    }

    if (room.rematchOfferFrom === user.id) {
      return;
    }

    room.rematchOfferFrom = user.id;

    socket.to(`game:${gameId}`).emit('rematch:requested', {
      fromUserId: user.id,
      fromUsername: user.username,
    });
  }

  /**
   * Rematch acceptance: atomically create new game with swapped colors (prevents duplicate rematches)
   */
  static async handleRematchAccept(gameId: string, socket: Socket, io: Server): Promise<void> {
    const user = socket.data.user;
    if (!user || !Types.ObjectId.isValid(gameId)) return;

    await this.runWithGameLock(gameId, async () => {
      const game = await Game.findById(gameId);
      if (!game || (game.gameMode !== 'MULTIPLAYER' && game.gameMode !== 'TOURNAMENT') || game.result === 'IN_PROGRESS') return;

      if (game.tournamentId) {
        socket.emit('game:error', { message: 'Completed tournament matches cannot be replayed' });
        return;
      }

      const room = await this.ensureRoomWithUsernames(game);

      if (room.rematchGameId) {
        socket.emit('rematch:created', { newGameId: room.rematchGameId });
        return;
      }

      if (room.isCreatingRematch) {
        return;
      }

      if (!room.rematchOfferFrom || room.rematchOfferFrom === user.id) {
        return;
      }

      const isWhite = user.id === room.whitePlayerId;
      const isBlack = user.id === room.blackPlayerId;
      if (!isWhite && !isBlack) return;

      // Mark synchronously before await to prevent concurrent duplicate game creation
      room.isCreatingRematch = true;
      room.rematchOfferFrom = null;

      try {
        const newWhiteId = room.blackPlayerId;
        const newBlackId = room.whitePlayerId;

        const newGame = await GameService.createMultiplayerGame({
          whitePlayerId: newWhiteId,
          blackPlayerId: newBlackId,
          initialMinutes: 10,
          incrementSeconds: 0,
        });

        const newGameId = newGame._id.toString();
        room.rematchGameId = newGameId;

        // Pre-initialize new game's room with accurate swapped usernames
        this.getOrCreateRoom(newGame, room.blackUsername, room.whiteUsername);

        io.to(`game:${gameId}`).emit('rematch:created', {
          newGameId,
        });
      } finally {
        room.isCreatingRematch = false;
      }
    });
  }

  /**
   * Clear all rooms for clean test teardown
   */
  static clearRooms(): void {
    for (const room of this.rooms.values()) {
      if (room.clockInterval) clearInterval(room.clockInterval);
      if (room.disconnectGraceTimer) clearTimeout(room.disconnectGraceTimer);
    }
    this.rooms.clear();
    this.gameLocks.clear();
  }
}
