import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { Types } from 'mongoose';
import { config } from '../config/env';
import { Game } from '../models';
import { authenticateSocket } from './socket.auth';
import { MatchmakingService, MatchmakingQueueEntry } from './matchmaking.service';
import { GameRoomManager } from './game-room.manager';

let ioInstance: Server | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
  if (ioInstance) {
    return ioInstance;
  }

  const allowedOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://online-chess-academy-for-kids.vercel.app',
    'https://online-chess-academy-for-kids-97ai.vercel.app',
  ];

  if (config.frontendUrl) {
    const normalized = config.frontendUrl.replace(/\/$/, '');
    if (!allowedOrigins.includes(normalized)) {
      allowedOrigins.push(normalized);
    }
  }

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/$/, '');
        const isAllowed =
          allowedOrigins.includes(normalized) ||
          normalized.endsWith('.vercel.app') ||
          normalized.startsWith('http://localhost:') ||
          normalized.startsWith('http://127.0.0.1:');
        callback(null, isAllowed);
      },
      credentials: true,
    },
    pingTimeout: 30000,
    pingInterval: 25000,
  });

  // Enforce JWT Socket Authentication
  io.use(authenticateSocket);

  // Connection Handler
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

        if (user.role !== 'STUDENT') {
          const msg = 'Only authenticated student accounts can join online matchmaking';
          socket.emit('game:error', { message: msg });
          if (callback) callback({ success: false, error: msg });
          return;
        }

        // Prevent concurrent queue:join race condition from the same student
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

            // Initialize room state with accurate player usernames
            GameRoomManager.getOrCreateRoom(game, whitePlayer.username, blackPlayer.username);

            // Notify White Player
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

            // Notify Black Player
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
        const { gameId } = data || {};
        if (!gameId || !Types.ObjectId.isValid(gameId)) {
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
        const { gameId } = data || {};
        if (!gameId || !Types.ObjectId.isValid(gameId)) return;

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
          if (!data?.gameId) {
            socket.emit('game:moveRejected', { reason: 'Invalid game' });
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
        if (!data?.gameId) return;
        await GameRoomManager.handleResign(data.gameId, socket, io);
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
        if (!data?.gameId) return;
        await GameRoomManager.handleRematchRequest(data.gameId, socket);
      } catch (err) {
        socket.emit('game:error', {
          message: err instanceof Error ? err.message : 'Rematch request failed',
        });
      }
    });

    socket.on('rematch:accept', async (data: { gameId: string }) => {
      try {
        if (!data?.gameId) return;
        await GameRoomManager.handleRematchAccept(data.gameId, socket, io);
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
