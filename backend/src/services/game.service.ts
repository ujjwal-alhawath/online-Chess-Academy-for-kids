import { Types } from 'mongoose';
import { Chess } from 'chess.js';
import { Game, IGame, StudentProfile, GameMode, AiLevel } from '../models';
import { GamificationService } from './gamification.service';
import { MasteryService } from './mastery.service';

export interface CreateGameParams {
  userId: string;
  gameMode?: GameMode;
  aiLevel?: AiLevel;
  playerColor?: 'white' | 'black' | 'random';
  timeControl?: {
    initialMinutes?: number;
    incrementSeconds?: number;
  };
}

export interface MakeMoveParams {
  gameId: string;
  userId: string;
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  timeRemaining?: number;
  whiteTimeRemainingMs?: number;
  blackTimeRemainingMs?: number;
}

function createGameError(message: string, statusCode: number, code: string): Error {
  const err = new Error(message);
  (err as unknown as { statusCode: number; code: string }).statusCode = statusCode;
  (err as unknown as { statusCode: number; code: string }).code = code;
  return err;
}

export class GameService {
  /**
   * Create a new game instance for an authenticated student.
   */
  static async createGame(params: CreateGameParams): Promise<IGame> {
    const { userId, gameMode = 'AI', aiLevel = 'EASY', playerColor = 'white', timeControl } = params;

    let chosenColor = playerColor;
    if (chosenColor === 'random') {
      chosenColor = Math.random() < 0.5 ? 'white' : 'black';
    }

    const userObjectId = new Types.ObjectId(userId);

    let whitePlayerId: Types.ObjectId | null = null;
    let blackPlayerId: Types.ObjectId | null = null;
    let whiteIsAI = false;
    let blackIsAI = false;

    if (gameMode === 'AI') {
      if (chosenColor === 'white') {
        whitePlayerId = userObjectId;
        whiteIsAI = false;
        blackPlayerId = null;
        blackIsAI = true;
      } else {
        whitePlayerId = null;
        whiteIsAI = true;
        blackPlayerId = userObjectId;
        blackIsAI = false;
      }
    } else {
      // PRACTICE or FRIEND mode
      whitePlayerId = userObjectId;
      whiteIsAI = false;
      blackPlayerId = null;
      blackIsAI = false;
    }

    const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    const game = await Game.create({
      whitePlayerId,
      blackPlayerId,
      whiteIsAI,
      blackIsAI,
      aiLevel: gameMode === 'AI' ? aiLevel : null,
      gameMode,
      timeControl: {
        initialMinutes: timeControl?.initialMinutes || 10,
        incrementSeconds: timeControl?.incrementSeconds || 0,
      },
      initialFen,
      currentFen: initialFen,
      moves: [],
      pgn: '',
      result: 'IN_PROGRESS',
      terminationReason: null,
      startedAt: new Date(),
      completedAt: null,
    });

    return game;
  }

  /**
   * Create a new real-time multiplayer game between two authenticated students.
   */
  static async createMultiplayerGame(params: {
    whitePlayerId: string;
    blackPlayerId: string;
    initialMinutes?: number;
    incrementSeconds?: number;
    tournamentId?: string | null;
  }): Promise<IGame> {
    const {
      whitePlayerId,
      blackPlayerId,
      initialMinutes = 10,
      incrementSeconds = 0,
      tournamentId = null,
    } = params;
    const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const initialMs = initialMinutes * 60 * 1000;

    const game = await Game.create({
      whitePlayerId: new Types.ObjectId(whitePlayerId),
      blackPlayerId: new Types.ObjectId(blackPlayerId),
      whiteIsAI: false,
      blackIsAI: false,
      aiLevel: null,
      gameMode: 'MULTIPLAYER',
      tournamentId: tournamentId ? new Types.ObjectId(tournamentId) : null,
      timeControl: {
        initialMinutes,
        incrementSeconds,
      },
      whiteTimeRemainingMs: initialMs,
      blackTimeRemainingMs: initialMs,
      initialFen,
      currentFen: initialFen,
      moves: [],
      pgn: '',
      result: 'IN_PROGRESS',
      terminationReason: null,
      startedAt: new Date(),
      completedAt: null,
    });

    return game;
  }

  /**
   * Safe, idempotent gamification & match stats awarding for multiplayer & tournament games.
   */
  static async handleMultiplayerRewards(game: IGame): Promise<void> {
    if (
      game.result === 'IN_PROGRESS' ||
      (game.gameMode !== 'MULTIPLAYER' && game.gameMode !== 'TOURNAMENT')
    ) {
      return;
    }

    const gameIdStr = game._id.toString();
    const isTournament = Boolean(game.tournamentId);
    const finishSource = isTournament ? 'TOURNAMENT_MATCH_FINISH' : 'MULTIPLAYER_GAME_FINISH';
    const winSource = isTournament ? 'TOURNAMENT_MATCH_WIN' : 'MULTIPLAYER_GAME_WIN';
    const finishReason = isTournament
      ? 'Completed tournament chess match'
      : 'Completed multiplayer chess match';
    const winReason = isTournament
      ? 'Victory in tournament chess match'
      : 'Victory in multiplayer chess match';

    // 1. Process White Player
    if (game.whitePlayerId) {
      const whiteStudent = await StudentProfile.findOne({ userId: game.whitePlayerId });
      if (whiteStudent) {
        const finishRes = await GamificationService.awardXp(
          whiteStudent._id,
          25,
          finishReason,
          finishSource,
          gameIdStr
        );

        if (game.result === 'WHITE_WON') {
          await GamificationService.awardXp(
            whiteStudent._id,
            50,
            winReason,
            winSource,
            gameIdStr
          );
        }

        if (isTournament) {
          await GamificationService.awardBadge(whiteStudent._id, 'TOURNAMENT_PLAYER');
        }

        if (!finishRes.duplicatePrevented) {
          whiteStudent.gamesPlayed += 1;
          if (game.result === 'WHITE_WON') {
            whiteStudent.gamesWon += 1;
          } else if (game.result === 'DRAW') {
            whiteStudent.gamesDrawn += 1;
          } else {
            whiteStudent.gamesLost += 1;
          }
          await whiteStudent.save();
          await GamificationService.recordStudentActivity(whiteStudent._id);

          try {
            await MasteryService.recordGameOutcome({
              studentId: whiteStudent._id,
              gameId: gameIdStr,
              outcome:
                game.result === 'WHITE_WON'
                  ? 'WIN'
                  : game.result === 'DRAW'
                    ? 'DRAW'
                    : 'LOSS',
              terminationReason: game.terminationReason,
              moveCount: game.moves.length,
              aiLevel: game.aiLevel,
              gameMode: game.gameMode,
              completedAt: game.completedAt || new Date(),
            });
          } catch (adaptiveErr) {
            console.error('[Adaptive] Multiplayer white mastery error:', adaptiveErr);
          }
        }
      }
    }

    // 2. Process Black Player
    if (game.blackPlayerId) {
      const blackStudent = await StudentProfile.findOne({ userId: game.blackPlayerId });
      if (blackStudent) {
        const finishRes = await GamificationService.awardXp(
          blackStudent._id,
          25,
          finishReason,
          finishSource,
          gameIdStr
        );

        if (game.result === 'BLACK_WON') {
          await GamificationService.awardXp(
            blackStudent._id,
            50,
            winReason,
            winSource,
            gameIdStr
          );
        }

        if (isTournament) {
          await GamificationService.awardBadge(blackStudent._id, 'TOURNAMENT_PLAYER');
        }

        if (!finishRes.duplicatePrevented) {
          blackStudent.gamesPlayed += 1;
          if (game.result === 'BLACK_WON') {
            blackStudent.gamesWon += 1;
          } else if (game.result === 'DRAW') {
            blackStudent.gamesDrawn += 1;
          } else {
            blackStudent.gamesLost += 1;
          }
          await blackStudent.save();
          await GamificationService.recordStudentActivity(blackStudent._id);

          try {
            await MasteryService.recordGameOutcome({
              studentId: blackStudent._id,
              gameId: gameIdStr,
              outcome:
                game.result === 'BLACK_WON'
                  ? 'WIN'
                  : game.result === 'DRAW'
                    ? 'DRAW'
                    : 'LOSS',
              terminationReason: game.terminationReason,
              moveCount: game.moves.length,
              aiLevel: game.aiLevel,
              gameMode: game.gameMode,
              completedAt: game.completedAt || new Date(),
            });
          } catch (adaptiveErr) {
            console.error('[Adaptive] Multiplayer black mastery error:', adaptiveErr);
          }
        }
      }
    }
  }

  /**
   * Retrieve game by ID, with participant/admin authorization check.
   */
  static async getGameById(gameId: string, userId: string, userRole?: string): Promise<IGame> {
    if (!Types.ObjectId.isValid(gameId)) {
      const err = new Error('Invalid game ID format');
      (err as unknown as { statusCode: number }).statusCode = 400;
      throw err;
    }

    const game = await Game.findById(gameId)
      .populate('whitePlayerId', 'username email')
      .populate('blackPlayerId', 'username email');

    if (!game) {
      const err = new Error('Game not found');
      (err as unknown as { statusCode: number }).statusCode = 404;
      throw err;
    }

    // Authorization check: User must be a participant or an ADMIN
    const isWhite = game.whitePlayerId && game.whitePlayerId._id?.toString() === userId;
    const isBlack = game.blackPlayerId && game.blackPlayerId._id?.toString() === userId;
    const isAdmin = userRole === 'ADMIN';

    if (!isWhite && !isBlack && !isAdmin) {
      const err = new Error('Access denied: You are not an authorized participant in this game');
      (err as unknown as { statusCode: number }).statusCode = 403;
      throw err;
    }

    return game;
  }

  /**
   * Server-side authoritative move validation & state update.
   */
  static async makeMove(params: MakeMoveParams): Promise<{
    game: IGame;
    move: {
      san: string;
      from: string;
      to: string;
      piece: string;
      promotion?: string;
      timeRemaining?: number;
    };
    isTerminal: boolean;
    result: string;
    nextTurn: 'w' | 'b';
  }> {
    const {
      gameId,
      userId,
      from,
      to,
      promotion,
      timeRemaining,
      whiteTimeRemainingMs,
      blackTimeRemainingMs,
    } = params;

    if (!Types.ObjectId.isValid(gameId)) {
      throw createGameError('Invalid game ID format', 400, 'INVALID_GAME');
    }

    const game = await Game.findById(gameId);
    if (!game) {
      throw createGameError('Game not found', 404, 'INVALID_GAME');
    }

    if (game.result !== 'IN_PROGRESS') {
      throw createGameError(
        `Game has already finished with result: ${game.result}`,
        400,
        'GAME_FINISHED'
      );
    }

    // 1. Validate participant authorization before checking turns
    const isWhite = game.whitePlayerId?.toString() === userId;
    const isBlack = game.blackPlayerId?.toString() === userId;

    if (!isWhite && !isBlack) {
      throw createGameError('You are not a participant in this game', 403, 'NOT_PARTICIPANT');
    }

    // 2. Reconstruct current chess state
    const chess = new Chess(game.currentFen);
    const turn = chess.turn(); // 'w' | 'b'

    // 3. Validate current turn authorization
    if (game.gameMode === 'PRACTICE' && isWhite) {
      // Single-player local pass-and-play sandbox allows white owner to play both sides
    } else if (turn === 'w') {
      if (game.whiteIsAI) {
        if (!isBlack) {
          throw createGameError('It is not your turn to submit this move', 403, 'NOT_YOUR_TURN');
        }
      } else if (!isWhite) {
        throw createGameError('It is White’s turn to move', 403, 'NOT_YOUR_TURN');
      }
    } else {
      // turn === 'b'
      if (game.blackIsAI) {
        if (!isWhite) {
          throw createGameError('It is not your turn to submit this move', 403, 'NOT_YOUR_TURN');
        }
      } else if (!isBlack) {
        throw createGameError('It is Black’s turn to move', 403, 'NOT_YOUR_TURN');
      }
    }

    // 4. Authoritative chess rule validation
    let moveResult;
    try {
      moveResult = chess.move({
        from,
        to,
        promotion: promotion || undefined,
      });
    } catch {
      throw createGameError(`Illegal chess move from ${from} to ${to}`, 400, 'ILLEGAL_MOVE');
    }

    if (!moveResult) {
      throw createGameError(`Illegal chess move from ${from} to ${to}`, 400, 'ILLEGAL_MOVE');
    }

    // 5. Update authoritative board state & optional clock snapshots
    const newFen = chess.fen();
    const newPgn = chess.pgn();

    game.currentFen = newFen;
    game.pgn = newPgn;
    if (whiteTimeRemainingMs !== undefined) {
      game.whiteTimeRemainingMs = whiteTimeRemainingMs;
    }
    if (blackTimeRemainingMs !== undefined) {
      game.blackTimeRemainingMs = blackTimeRemainingMs;
    }
    game.moves.push({
      moveNumber: game.moves.length + 1,
      from: moveResult.from,
      to: moveResult.to,
      piece: moveResult.piece,
      san: moveResult.san,
      promotion: moveResult.promotion,
      ...(timeRemaining !== undefined ? { timeRemaining } : {}),
    });

    // 6. Evaluate terminal game states
    let isTerminal = false;
    if (chess.isCheckmate()) {
      isTerminal = true;
      // Winner is the side that just moved!
      game.result = turn === 'w' ? 'WHITE_WON' : 'BLACK_WON';
      game.terminationReason = 'CHECKMATE';
      game.completedAt = new Date();
    } else if (
      chess.isDraw() ||
      chess.isStalemate() ||
      chess.isThreefoldRepetition() ||
      chess.isInsufficientMaterial()
    ) {
      isTerminal = true;
      game.result = 'DRAW';
      game.terminationReason = chess.isStalemate() ? 'STALEMATE' : 'DRAW_AGREED';
      game.completedAt = new Date();
    }

    await game.save();

    // 6. Gamification & Stat Integration upon terminal completion
    if (isTerminal && game.gameMode === 'AI') {
      const humanPlayerId = game.whiteIsAI ? game.blackPlayerId : game.whitePlayerId;
      if (humanPlayerId) {
        const student = await StudentProfile.findOne({ userId: humanPlayerId });
        if (student) {
          const gameIdStr = game._id.toString();
          const humanWon =
            (game.result === 'WHITE_WON' && !game.whiteIsAI) ||
            (game.result === 'BLACK_WON' && !game.blackIsAI);

          // Award +25 XP for game completion (idempotent via AI_GAME_FINISH)
          await GamificationService.awardXp(
            student._id,
            25,
            'Completed AI chess match',
            'AI_GAME_FINISH',
            gameIdStr
          );

          // Award +50 XP for victory (idempotent via AI_GAME_WIN)
          if (humanWon) {
            await GamificationService.awardXp(
              student._id,
              50,
              'Victory against AI chess opponent',
              'AI_GAME_WIN',
              gameIdStr
            );
          }

          // Update student match stats
          student.gamesPlayed += 1;
          if (humanWon) {
            student.gamesWon += 1;
          } else if (game.result === 'DRAW') {
            student.gamesDrawn += 1;
          } else {
            student.gamesLost += 1;
          }
          await student.save();

          // Increment daily activity streak
          await GamificationService.recordStudentActivity(student._id);

          try {
            await MasteryService.recordGameOutcome({
              studentId: student._id,
              gameId: gameIdStr,
              outcome: humanWon ? 'WIN' : game.result === 'DRAW' ? 'DRAW' : 'LOSS',
              terminationReason: game.terminationReason,
              moveCount: game.moves.length,
              aiLevel: game.aiLevel,
              gameMode: game.gameMode,
              completedAt: game.completedAt || new Date(),
            });
          } catch (adaptiveErr) {
            console.error('[Adaptive] AI game mastery error:', adaptiveErr);
          }
        }
      }
    } else if (isTerminal && (game.gameMode === 'MULTIPLAYER' || game.gameMode === 'TOURNAMENT')) {
      await GameService.handleMultiplayerRewards(game);
      if (game.tournamentId) {
        const { TournamentService } = await import('./tournament.service');
        await TournamentService.handleGameCompleted(game);
      }
    }

    await game.populate('whitePlayerId', 'username email');
    await game.populate('blackPlayerId', 'username email');

    return {
      game,
      move: {
        san: moveResult.san,
        from: moveResult.from,
        to: moveResult.to,
        piece: moveResult.piece,
        promotion: moveResult.promotion,
        ...(timeRemaining !== undefined ? { timeRemaining } : {}),
      },
      isTerminal,
      result: game.result,
      nextTurn: chess.turn(),
    };
  }

  /**
   * Resign active game.
   */
  static async resignGame(gameId: string, userId: string): Promise<IGame> {
    if (!Types.ObjectId.isValid(gameId)) {
      const err = new Error('Invalid game ID format');
      (err as unknown as { statusCode: number }).statusCode = 400;
      throw err;
    }

    const game = await Game.findById(gameId);
    if (!game) {
      const err = new Error('Game not found');
      (err as unknown as { statusCode: number }).statusCode = 404;
      throw err;
    }

    if (game.result !== 'IN_PROGRESS') {
      const err = new Error('Game is not in progress');
      (err as unknown as { statusCode: number }).statusCode = 400;
      throw err;
    }

    const isWhite = game.whitePlayerId?.toString() === userId;
    const isBlack = game.blackPlayerId?.toString() === userId;

    if (!isWhite && !isBlack) {
      const err = new Error('You are not a participant in this game');
      (err as unknown as { statusCode: number }).statusCode = 403;
      throw err;
    }

    // If white resigns, black wins; if black resigns, white wins
    game.result = isWhite ? 'BLACK_WON' : 'WHITE_WON';
    game.terminationReason = 'RESIGNATION';
    game.completedAt = new Date();
    await game.save();

    // Gamification & Stat Integration for completion
    if (game.gameMode === 'AI') {
      const student = await StudentProfile.findOne({ userId });
      if (student) {
        const gameIdStr = game._id.toString();
        // Award completion XP (encouragement for finishing game)
        await GamificationService.awardXp(
          student._id,
          25,
          'Completed AI chess match',
          'AI_GAME_FINISH',
          gameIdStr
        );

        student.gamesPlayed += 1;
        student.gamesLost += 1;
        await student.save();

        await GamificationService.recordStudentActivity(student._id);

        try {
          await MasteryService.recordGameOutcome({
            studentId: student._id,
            gameId: gameIdStr,
            outcome: 'LOSS',
            terminationReason: game.terminationReason,
            moveCount: game.moves.length,
            aiLevel: game.aiLevel,
            gameMode: game.gameMode,
            completedAt: game.completedAt || new Date(),
          });
        } catch (adaptiveErr) {
          console.error('[Adaptive] AI resign mastery error:', adaptiveErr);
        }
      }
    } else if (game.gameMode === 'MULTIPLAYER' || game.gameMode === 'TOURNAMENT') {
      await GameService.handleMultiplayerRewards(game);
      if (game.tournamentId) {
        const { TournamentService } = await import('./tournament.service');
        await TournamentService.handleGameCompleted(game);
      }
    }

    return game;
  }

  /**
   * Fetch paginated game history for authenticated user.
   */
  static async getGameHistory(
    userId: string,
    page: number = 1,
    limit: number = 10
  ): Promise<{
    games: IGame[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const safePage = Math.max(1, Math.floor(Number.isFinite(page) ? page : 1));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 10)));
    const userObjectId = new Types.ObjectId(userId);
    const query = {
      $or: [{ whitePlayerId: userObjectId }, { blackPlayerId: userObjectId }],
    };

    const skip = (safePage - 1) * safeLimit;

    const [games, total] = await Promise.all([
      Game.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .populate('whitePlayerId', 'username')
        .populate('blackPlayerId', 'username'),
      Game.countDocuments(query),
    ]);

    return {
      games,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit) || 1,
    };
  }
}

