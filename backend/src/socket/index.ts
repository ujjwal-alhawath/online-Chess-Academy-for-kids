import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { Types } from 'mongoose';
import { isOriginAllowed } from '../config/cors';
import { Game } from '../models';
import { logger } from '../utils/logger';
import { authenticateSocket } from './socket.auth';
import { MatchmakingService, MatchmakingQueueEntry } from './matchmaking.service';
import { GameRoomManager } from './game-room.manager';

let ioInstance: Server | null = null;
const SQUARE_REGEX = /^[a-h][1-8]$/;
const VALID_PROMOTIONS = new Set(['q', 'r', 'b', 'n']);

/**
 * Lightweight sliding-window rate guard per Socket.IO connection
 * preventing rapid event flooding without interrupting normal chess play.
 */
function allowSocketEvent(
  socket: Socket,
  bucket: string,
  maxEvents: number = 25,
  windowMs: number = 5000
): boolean {
  const now = Date.now();
  if (!socket.data.rateBuckets) {
    socket.data.rateBuckets = new Map<string, number[]>();
  }
  const buckets = socket.data.rateBuckets as Map<string, number[]>;
  const recent = (buckets.get(bucket) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxEvents) {
    return false;
  }
  recent.push(now);
  buckets.set(bucket, recent);
  return true;
}

export function initSocketServer(httpServer: HttpServer): Server {
  if (ioInstance) {
    return ioInstance;
  }

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'), false);
      },
      credentials: true,
    },
    maxHttpBufferSize: 16 * 1024, // 16KB per WebSocket frame
    pingTimeout: 30000,
    pingInterval: 25000,
  });

  // Enforce JWT Socket Authentication
  io.use(authenticateSocket);

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;

    // ----------------------------------------------------
    // MATCHMAKING EVENTS
    // ----------------------------------------------------
    socket.on('queue:join', async (callback?: (res: unknown) => void) => {
      try {
        if (!user) {
          if (callback) callback({ success: false, error: 'Authentication required' });
          return;
        }
        if (!allowSocketEvent(socket, 'queue', 10, 5000)) {
          const msg = 'Too many queue requests. Please wait a moment.';
          socket.emit('game:error', { message: msg });
          if (callback) callback({ success: false, error: msg });
          return;
        }
        if (user.role !== 'STUDENT') {
          const msg = 'Only authenticated student accounts can join online matchmaking';
          socket.emit('game:error', { message: msg });
          if (callback) callback({ success: false, error: msg });
          return;
        }

        if (!MatchmakingService.acquireUserLock(user.id)) {
          return;
        }

        try {
          const entry: MatchmakingQueueEntry = {
            userId: user.id,
            socketId: socket.id,
            username: user.username,
            rating: user.rating || 500,
            joinedAt: new Date(),
          };

          const match = await MatchmakingService.findMatch(
            entry,
            (sid) => Boolean(io.sockets.sockets.get(sid)?.connected)
          );

          if (match) {
            const { game, whitePlayer, blackPlayer } = match;
            GameRoomManager.getOrCreateRoom(game, whitePlayer.username, blackPlayer.username);

            io.to(whitePlayer.socketId).emit('matchmaking:found', {
              gameId: game._id.toString(),
              playerColor: 'white',
              opponent: {
                userId: blackPlayer.userId,
                username: blackPlayer.username,
                rating: blackPlayer.rating,
              },
              game,
            });

            io.to(blackPlayer.socketId).emit('matchmaking:found', {
              gameId: game._id.toString(),
              playerColor: 'black',
              opponent: {
                userId: whitePlayer.userId,
                username: whitePlayer.username,
                rating: whitePlayer.rating,
              },
              game,
            });

            if (callback) callback({ success: true, matched: true, gameId: game._id.toString() });
          } else {
            MatchmakingService.joinQueue(entry);
            socket.emit('queue:joined', {
              rating: entry.rating,
              joinedAt: entry.joinedAt.toISOString(),
            });
            if (callback) callback({ success: true, matched: false, queued: true });
          }
        } finally {
          MatchmakingService.releaseUserLock(user.id);
        }
      } catch (err) {
        logger.warn('Socket queue:join failure', {
          service: 'chess-hero-socket',
          message: err instanceof Error ? err.message : 'queue error',
        });
        socket.emit('game:error', {
          message: err instanceof Error ? err.message : 'Failed to join matchmaking queue',
        });
      }
    });

    socket.on('queue:leave', (callback?: (res: unknown) => void) => {
      if (!user) return;
      MatchmakingService.leaveQueue(user.id);
      socket.emit('queue:left', { success: true });
      if (callback) callback({ success: true });
    });

    // ----------------------------------------------------
    // MULTIPLAYER GAME EVENTS
    // ----------------------------------------------------
    socket.on('game:join', async (data: { gameId: string }, callback?: (res: unknown) => void) => {
      try {
        if (!allowSocketEvent(socket, 'join', 15, 5000)) {
          const msg = 'Too many join requests';
          if (callback) callback({ success: false, error: msg });
          socket.emit('game:error', { message: msg });
          return;
        }
        const { gameId } = (data && typeof data === 'object' ? data : {}) as { gameId?: unknown };
        if (typeof gameId !== 'string' || !Types.ObjectId.isValid(gameId)) {
          if (callback) callback({ success: false, error: 'Invalid game ID' });
          socket.emit('game:error', { message: 'Invalid game ID' });
          return;
        }

        const game = await Game.findById(gameId);
        if (!game) {
          if (callback) callback({ success: false, error: 'Game not found' });
          socket.emit('game:error', { message: 'Game not found' });
          return;
        }

        await GameRoomManager.ensureRoomWithUsernames(game);
        const result = GameRoomManager.handleJoinRoom(game, socket, io);
        if (!result.authorized || !result.state) {
          if (callback) callback({ success: false, error: result.error });
          socket.emit('game:error', { message: result.error });
          return;
        }

        socket.emit('game:state', result.state);
        if (callback) callback({ success: true, state: result.state });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to join game room';
        if (callback) callback({ success: false, error: message });
        socket.emit('game:error', { message });
      }
    });

    socket.on('game:resync', async (data: { gameId: string }) => {
      try {
        if (!allowSocketEvent(socket, 'resync', 15, 5000)) return;
        const { gameId } = (data && typeof data === 'object' ? data : {}) as { gameId?: unknown };
        if (typeof gameId !== 'string' || !Types.ObjectId.isValid(gameId)) return;

        const game = await Game.findById(gameId);
        if (!game) return;

        await GameRoomManager.ensureRoomWithUsernames(game);
        const result = GameRoomManager.handleJoinRoom(game, socket, io);
        if (result.authorized && result.state) {
          socket.emit('game:resync', result.state);
        }
      } catch (err) {
        socket.emit('game:error', {
          message: err instanceof Error ? err.message : 'Failed to resync game state',
        });
      }
    });

    socket.on(
      'game:move',
      async (data: { gameId: string; from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
        try {
          if (!allowSocketEvent(socket, 'move', 25, 5000)) {
            socket.emit('game:moveRejected', { reason: 'Move rate limit exceeded. Please slow down.' });
            return;
          }
          if (
            !data ||
            typeof data !== 'object' ||
            typeof data.gameId !== 'string' ||
            !Types.ObjectId.isValid(data.gameId)
          ) {
            socket.emit('game:moveRejected', { reason: 'Invalid game' });
            return;
          }
          if (
            typeof data.from !== 'string' ||
            typeof data.to !== 'string' ||
            !SQUARE_REGEX.test(data.from) ||
            !SQUARE_REGEX.test(data.to) ||
            (data.promotion !== undefined &&
              (typeof data.promotion !== 'string' || !VALID_PROMOTIONS.has(data.promotion)))
          ) {
            socket.emit('game:moveRejected', { reason: 'Malformed move coordinates' });
            return;
          }
          await GameRoomManager.handleMove(data.gameId, data, socket, io);
        } catch (err) {
          socket.emit('game:moveRejected', {
            reason: err instanceof Error ? err.message : 'Move failed',
          });
        }
      }
    );

    socket.on('game:resign', async (data: { gameId: string }) => {
      try {
        if (!allowSocketEvent(socket, 'resign', 5, 5000)) return;
        const { gameId } = (data && typeof data === 'object' ? data : {}) as { gameId?: unknown };
        if (typeof gameId !== 'string' || !Types.ObjectId.isValid(gameId)) return;
        await GameRoomManager.handleResign(gameId, socket, io);
      } catch (err) {
        socket.emit('game:error', {
          message: err instanceof Error ? err.message : 'Resignation failed',
        });
      }
    });

    // ----------------------------------------------------
    // REMATCH EVENTS
    // ----------------------------------------------------
    socket.on('rematch:request', async (data: { gameId: string }) => {
      try {
        if (!allowSocketEvent(socket, 'rematch', 5, 5000)) return;
        const { gameId } = (data && typeof data === 'object' ? data : {}) as { gameId?: unknown };
        if (typeof gameId !== 'string' || !Types.ObjectId.isValid(gameId)) return;
        await GameRoomManager.handleRematchRequest(gameId, socket);
      } catch (err) {
        socket.emit('game:error', {
          message: err instanceof Error ? err.message : 'Rematch request failed',
        });
      }
    });

    socket.on('rematch:accept', async (data: { gameId: string }) => {
      try {
        if (!allowSocketEvent(socket, 'rematch', 5, 5000)) return;
        const { gameId } = (data && typeof data === 'object' ? data : {}) as { gameId?: unknown };
        if (typeof gameId !== 'string' || !Types.ObjectId.isValid(gameId)) return;
        await GameRoomManager.handleRematchAccept(gameId, socket, io);
      } catch (err) {
        socket.emit('game:error', {
          message: err instanceof Error ? err.message : 'Rematch acceptance failed',
        });
      }
    });

    // ----------------------------------------------------
    // DISCONNECTION HANDLER
    // ----------------------------------------------------
    socket.on('disconnect', () => {
      MatchmakingService.handleDisconnect(socket.id);
      GameRoomManager.handleDisconnect(socket, io);
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}
