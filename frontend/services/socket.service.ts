import { io, Socket } from 'socket.io-client';
import { getAuthToken } from '../lib/api';

function getSocketUrl(): string {
  if (process.env.NEXT_PUBLIC_SOCKET_URL) {
    return process.env.NEXT_PUBLIC_SOCKET_URL;
  }
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/?$/, '');
  }
  if (typeof window !== 'undefined' && process.env.NODE_ENV === 'production') {
    return window.location.origin;
  }
  return 'http://localhost:5000';
}

class SocketService {
  private socket: Socket | null = null;
  private lastToken: string | null = null;

  connect(): Socket {
    const token = getAuthToken();

    if (this.socket && this.lastToken === token) {
      if (this.socket.connected || this.socket.active) {
        return this.socket;
      }
      this.socket.connect();
      return this.socket;
    }

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    const url = getSocketUrl();
    this.lastToken = token;

    this.socket = io(url, {
      auth: {
        token: token || undefined,
      },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    return this.socket;
  }

  getSocket(): Socket | null {
    return this.socket;
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.lastToken = null;
  }

  joinQueue(): void {
    const socket = this.connect();
    if (socket.connected) {
      socket.emit('queue:join');
    } else {
      socket.once('connect', () => {
        socket.emit('queue:join');
      });
    }
  }

  leaveQueue(): void {
    if (this.socket) {
      this.socket.emit('queue:leave');
    }
  }

  joinGame(gameId: string, callback?: (res: unknown) => void): void {
    if (this.socket) {
      this.socket.emit('game:join', { gameId }, callback);
    }
  }

  resyncGame(gameId: string): void {
    if (this.socket) {
      this.socket.emit('game:resync', { gameId });
    }
  }

  sendMove(gameId: string, move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }): void {
    if (this.socket) {
      this.socket.emit('game:move', { gameId, ...move });
    }
  }

  resign(gameId: string): void {
    if (this.socket) {
      this.socket.emit('game:resign', { gameId });
    }
  }

  requestRematch(gameId: string): void {
    if (this.socket) {
      this.socket.emit('rematch:request', { gameId });
    }
  }

  acceptRematch(gameId: string): void {
    if (this.socket) {
      this.socket.emit('rematch:accept', { gameId });
    }
  }
}

export const socketService = new SocketService();
