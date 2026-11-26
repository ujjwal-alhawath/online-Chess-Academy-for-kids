import { GameService } from '../services/game.service';
import { IGame } from '../models';

export interface MatchmakingQueueEntry {
  userId: string;
  socketId: string;
  username: string;
  rating: number;
  joinedAt: Date;
}

export interface MatchResult {
  game: IGame;
  whitePlayer: MatchmakingQueueEntry;
  blackPlayer: MatchmakingQueueEntry;
}

export class MatchmakingService {
  // In-memory queue map keyed by userId for O(1) lookup & duplicate prevention
  private static queue: Map<string, MatchmakingQueueEntry> = new Map();
  // Synchronous in-flight guard preventing concurrent queue:join race conditions for same user
  private static inFlightUsers: Set<string> = new Set();

  /**
   * Return number of students currently waiting in queue
   */
  static getQueueCount(): number {
    return this.queue.size;
  }

  /**
   * Check if user is currently queued
   */
  static isUserInQueue(userId: string): boolean {
    return this.queue.has(userId);
  }

  static isUserInFlight(userId: string): boolean {
    return this.inFlightUsers.has(userId);
  }

  static acquireUserLock(userId: string): boolean {
    if (this.inFlightUsers.has(userId)) {
      return false;
    }
    this.inFlightUsers.add(userId);
    return true;
  }

  static releaseUserLock(userId: string): void {
    this.inFlightUsers.delete(userId);
  }

  /**
   * Add student to queue or update socket ID if reconnecting
   */
  static joinQueue(entry: MatchmakingQueueEntry): { status: 'QUEUED' | 'ALREADY_QUEUED' } {
    if (this.queue.has(entry.userId)) {
      // Update socketId in case client refreshed/reconnected
      this.queue.set(entry.userId, entry);
      return { status: 'ALREADY_QUEUED' };
    }

    this.queue.set(entry.userId, entry);
    return { status: 'QUEUED' };
  }

  /**
   * Remove student from matchmaking queue
   */
  static leaveQueue(userId: string): boolean {
    return this.queue.delete(userId);
  }

  /**
   * Clean up queue entry by socket ID when disconnected
   */
  static handleDisconnect(socketId: string): string | null {
    for (const [userId, entry] of this.queue.entries()) {
      if (entry.socketId === socketId) {
        this.queue.delete(userId);
        return userId;
      }
    }
    return null;
  }

  /**
   * Find a compatible match for the candidate student.
   * Matches within +/- 200 rating points.
   * Prevents self-matching and stale disconnected entries.
   * Atomically removes matched opponent from queue to prevent race conditions.
   */
  static async findMatch(
    candidate: MatchmakingQueueEntry,
    isSocketConnected?: (socketId: string) => boolean
  ): Promise<MatchResult | null> {
    for (const [waitingUserId, waitingEntry] of this.queue.entries()) {
      // Rule 1: Never match a student with themselves
      if (waitingUserId === candidate.userId) {
        continue;
      }

      // Rule 2: Prune stale/abandoned disconnected entries before matching
      if (isSocketConnected && !isSocketConnected(waitingEntry.socketId)) {
        this.queue.delete(waitingUserId);
        continue;
      }

      // Rule 3: Compatibility check (+/- 200 rating)
      const ratingDiff = Math.abs(candidate.rating - waitingEntry.rating);
      if (ratingDiff <= 200) {
        // Matched! Atomically remove both players from the queue synchronously before await
        this.queue.delete(waitingUserId);
        this.queue.delete(candidate.userId);

        // Fair random color assignment
        const candidateIsWhite = Math.random() < 0.5;
        const whitePlayer = candidateIsWhite ? candidate : waitingEntry;
        const blackPlayer = candidateIsWhite ? waitingEntry : candidate;

        // Create authoritative multiplayer game in MongoDB
        const game = await GameService.createMultiplayerGame({
          whitePlayerId: whitePlayer.userId,
          blackPlayerId: blackPlayer.userId,
          initialMinutes: 10,
          incrementSeconds: 0,
        });

        return {
          game,
          whitePlayer,
          blackPlayer,
        };
      }
    }

    return null;
  }

  /**
   * Reset / clear queue for testing
   */
  static clearQueue(): void {
    this.queue.clear();
    this.inFlightUsers.clear();
  }
}
