import { Types } from 'mongoose';
import {
  Tournament,
  ITournament,
  TournamentStatus,
  TournamentParticipant,
  ITournamentParticipant,
  TournamentMatch,
  ITournamentMatch,
  StudentProfile,
  Game,
  IGame,
} from '../models';
import { GameService } from './game.service';
import { GamificationService } from './gamification.service';
import { MasteryService } from './mastery.service';

export interface SafePlayerSummary {
  studentId: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  chessRating: number;
}

export interface CreateTournamentParams {
  userId: string;
  name: string;
  description?: string;
  format?: 'SINGLE_ELIMINATION';
  maxParticipants?: number;
  timeControl?: string;
  status?: 'DRAFT' | 'REGISTRATION_OPEN';
  registrationStartAt?: string | Date;
  registrationEndAt?: string | Date;
  startAt?: string | Date;
}

const VALID_STATUS_TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> = {
  DRAFT: ['REGISTRATION_OPEN', 'CANCELLED'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED', 'IN_PROGRESS', 'CANCELLED'],
  REGISTRATION_CLOSED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

function createTournamentError(message: string, statusCode: number): Error {
  const err = new Error(message);
  (err as unknown as { statusCode: number }).statusCode = statusCode;
  return err;
}

/**
 * Compute standard seeded single-elimination pairings for a power-of-two bracket size.
 * Guarantees top seeds get byes first and never creates a BYE vs BYE match when N > B/2.
 */
function generateSeedPairs(bracketSize: number): Array<[number, number]> {
  let seeds = [1, 2];
  while (seeds.length < bracketSize) {
    const nextSum = seeds.length * 2 + 1;
    const expanded: number[] = [];
    for (const s of seeds) {
      expanded.push(s, nextSum - s);
    }
    seeds = expanded;
  }

  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < seeds.length; i += 2) {
    pairs.push([seeds[i], seeds[i + 1]]);
  }
  return pairs;
}

function getRoundLabel(round: number, totalRounds: number): string {
  const roundsFromFinal = totalRounds - round;
  if (roundsFromFinal === 0) return 'Final';
  if (roundsFromFinal === 1) return 'Semifinals';
  if (roundsFromFinal === 2) return 'Quarterfinals';
  return `Round ${round}`;
}

function parseTimeControl(timeControlStr: string): {
  initialMinutes: number;
  incrementSeconds: number;
} {
  const parts = timeControlStr.split('+');
  const initialMinutes = Math.max(1, parseInt(parts[0] || '10', 10) || 10);
  const incrementSeconds = Math.max(0, parseInt(parts[1] || '0', 10) || 0);
  return { initialMinutes, incrementSeconds };
}

export class TournamentService {
  private static tournamentLocks: Map<string, Promise<void>> = new Map();
  private static matchLocks: Map<string, Promise<void>> = new Map();

  private static async runWithLock<T>(
    lockMap: Map<string, Promise<void>>,
    key: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const prev = lockMap.get(key) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => current);
    lockMap.set(key, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (lockMap.get(key) === chained) {
        lockMap.delete(key);
      }
    }
  }

  private static async runWithTournamentLock<T>(
    tournamentId: string,
    fn: () => Promise<T>
  ): Promise<T> {
    return this.runWithLock(this.tournamentLocks, tournamentId, fn);
  }

  private static async runWithMatchLock<T>(
    matchId: string,
    fn: () => Promise<T>
  ): Promise<T> {
    return this.runWithLock(this.matchLocks, matchId, fn);
  }

  private static validateObjectId(id: string, label: string = 'ID'): void {
    if (!Types.ObjectId.isValid(id)) {
      throw createTournamentError(`Invalid ${label} format`, 400);
    }
  }

  private static assertValidTransition(from: TournamentStatus, to: TournamentStatus): void {
    if (!VALID_STATUS_TRANSITIONS[from]?.includes(to)) {
      throw createTournamentError(
        `Invalid tournament status transition from ${from} to ${to}`,
        400
      );
    }
  }

  /**
   * Build safe player summary map (strictly excluding email, passwordHash, parentUserId)
   */
  private static async getSafePlayerMap(
    studentIds: Types.ObjectId[]
  ): Promise<Map<string, SafePlayerSummary>> {
    const uniqueIds = Array.from(new Set(studentIds.map((id) => id.toString()))).map(
      (id) => new Types.ObjectId(id)
    );
    if (uniqueIds.length === 0) return new Map();

    const profiles = await StudentProfile.find({ _id: { $in: uniqueIds } })
      .select('displayName avatar chessRating userId')
      .populate('userId', 'username');

    const map = new Map<string, SafePlayerSummary>();
    for (const p of profiles) {
      const userObj = p.userId as unknown as { _id?: Types.ObjectId; username?: string } | null;
      map.set(p._id.toString(), {
        studentId: p._id.toString(),
        userId: userObj?._id ? userObj._id.toString() : String(p.userId),
        displayName: p.displayName,
        username: userObj?.username || p.displayName,
        avatar: p.avatar,
        chessRating: p.chessRating,
      });
    }
    return map;
  }

  /**
   * Create a new tournament (ADMIN or TEACHER only)
   */
  static async createTournament(params: CreateTournamentParams): Promise<ITournament> {
    const now = new Date();
    const defaultStart = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const startAt = params.startAt ? new Date(params.startAt) : defaultStart;
    const registrationStartAt = params.registrationStartAt
      ? new Date(params.registrationStartAt)
      : now;
    const registrationEndAt = params.registrationEndAt
      ? new Date(params.registrationEndAt)
      : startAt;
    const endDate = new Date(startAt.getTime() + 7 * 24 * 60 * 60 * 1000);

    if (registrationEndAt < registrationStartAt) {
      throw createTournamentError(
        'Registration end date must be after registration start date',
        400
      );
    }

    const creatorObjectId = new Types.ObjectId(params.userId);
    const tournament = await Tournament.create({
      name: params.name,
      description: params.description || '',
      organizerId: creatorObjectId,
      createdBy: creatorObjectId,
      format: params.format || 'SINGLE_ELIMINATION',
      registrationStartAt,
      registrationEndAt,
      startAt,
      startDate: startAt,
      endDate,
      timeControl: params.timeControl || '10+0',
      status: params.status || 'DRAFT',
      maxParticipants: params.maxParticipants || 16,
      currentRound: 0,
      totalRounds: 0,
      winnerId: null,
      completedAt: null,
    });

    return tournament;
  }

  /**
   * List tournaments with safe pagination, participant counts, and safe winner details
   */
  static async listTournaments(
    statusFilter?: string,
    page: number = 1,
    limit: number = 20
  ) {
    const query: Record<string, unknown> = {};
    if (statusFilter && statusFilter !== 'ALL') {
      query.status = statusFilter;
    }

    const safePage = Math.max(1, Math.floor(Number.isFinite(page) ? page : 1));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 20)));
    const skip = (safePage - 1) * safeLimit;

    const tournaments = await Tournament.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit);
    const tournamentIds = tournaments.map((t) => t._id);

    const counts = await TournamentParticipant.aggregate<{
      _id: Types.ObjectId;
      count: number;
    }>([
      { $match: { tournamentId: { $in: tournamentIds } } },
      { $group: { _id: '$tournamentId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));

    const winnerIds = tournaments
      .map((t) => t.winnerId)
      .filter((id): id is Types.ObjectId => Boolean(id));
    const playerMap = await this.getSafePlayerMap(winnerIds);

    return tournaments.map((t) => ({
      ...t.toObject(),
      participantCount: countMap.get(t._id.toString()) || 0,
      winner: t.winnerId ? playerMap.get(t.winnerId.toString()) || null : null,
    }));
  }

  /**
   * Get single tournament detail including user registration and active match
   */
  static async getTournamentDetails(tournamentId: string, userId: string) {
    this.validateObjectId(tournamentId, 'tournamentId');
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) {
      throw createTournamentError('Tournament not found', 404);
    }

    const participantCount = await TournamentParticipant.countDocuments({
      tournamentId: tournament._id,
    });

    const student = await StudentProfile.findOne({ userId });
    let isRegistered = false;
    let myParticipant: ITournamentParticipant | null = null;
    let myActiveMatch: Record<string, unknown> | null = null;

    if (student) {
      myParticipant = await TournamentParticipant.findOne({
        tournamentId: tournament._id,
        studentId: student._id,
      });
      isRegistered = Boolean(myParticipant);

      const activeMatch = await TournamentMatch.findOne({
        tournamentId: tournament._id,
        status: { $in: ['READY', 'IN_PROGRESS'] },
        $or: [{ player1Id: student._id }, { player2Id: student._id }],
      }).sort({ round: 1, matchNumber: 1 });

      if (activeMatch) {
        const ids = [activeMatch.player1Id, activeMatch.player2Id].filter(
          (id): id is Types.ObjectId => Boolean(id)
        );
        const pMap = await this.getSafePlayerMap(ids);
        myActiveMatch = {
          ...activeMatch.toObject(),
          player1: activeMatch.player1Id ? pMap.get(activeMatch.player1Id.toString()) || null : null,
          player2: activeMatch.player2Id ? pMap.get(activeMatch.player2Id.toString()) || null : null,
        };
      }
    }

    const winnerMap = tournament.winnerId
      ? await this.getSafePlayerMap([tournament.winnerId])
      : new Map();

    return {
      tournament: {
        ...tournament.toObject(),
        participantCount,
        winner: tournament.winnerId ? winnerMap.get(tournament.winnerId.toString()) || null : null,
      },
      isRegistered,
      myParticipant,
      myActiveMatch,
    };
  }

  /**
   * Open registration (DRAFT -> REGISTRATION_OPEN)
   */
  static async openRegistration(tournamentId: string): Promise<ITournament> {
    this.validateObjectId(tournamentId, 'tournamentId');
    return this.runWithTournamentLock(tournamentId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      this.assertValidTransition(tournament.status, 'REGISTRATION_OPEN');
      tournament.status = 'REGISTRATION_OPEN';
      await tournament.save();
      return tournament;
    });
  }

  /**
   * Close registration (REGISTRATION_OPEN -> REGISTRATION_CLOSED)
   */
  static async closeRegistration(tournamentId: string): Promise<ITournament> {
    this.validateObjectId(tournamentId, 'tournamentId');
    return this.runWithTournamentLock(tournamentId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      this.assertValidTransition(tournament.status, 'REGISTRATION_CLOSED');
      tournament.status = 'REGISTRATION_CLOSED';
      await tournament.save();
      return tournament;
    });
  }

  /**
   * Register authenticated student for tournament
   */
  static async registerStudent(
    tournamentId: string,
    userId: string
  ): Promise<ITournamentParticipant> {
    this.validateObjectId(tournamentId, 'tournamentId');

    const student = await StudentProfile.findOne({ userId });
    if (!student) {
      throw createTournamentError('Only students with an active profile can register', 403);
    }

    return this.runWithTournamentLock(tournamentId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      if (tournament.status !== 'REGISTRATION_OPEN') {
        throw createTournamentError(
          `Registration is not open (current status: ${tournament.status})`,
          400
        );
      }

      const now = new Date();
      if (tournament.registrationEndAt && now > tournament.registrationEndAt) {
        throw createTournamentError('Tournament registration deadline has passed', 400);
      }

      const existing = await TournamentParticipant.findOne({
        tournamentId: tournament._id,
        studentId: student._id,
      });
      if (existing) {
        throw createTournamentError('You are already registered in this tournament', 409);
      }

      const currentCount = await TournamentParticipant.countDocuments({
        tournamentId: tournament._id,
      });
      if (currentCount >= tournament.maxParticipants) {
        throw createTournamentError('Tournament has reached maximum participant capacity', 400);
      }

      try {
        const participant = await TournamentParticipant.create({
          tournamentId: tournament._id,
          studentId: student._id,
          userId: new Types.ObjectId(userId),
          status: 'REGISTERED',
          joinedAt: new Date(),
        });
        return participant;
      } catch (err: unknown) {
        const mongoCode = (err as { code?: number })?.code;
        if (mongoCode === 11000) {
          throw createTournamentError('You are already registered in this tournament', 409);
        }
        throw err;
      }
    });
  }

  /**
   * Unregister authenticated student prior to tournament start
   */
  static async unregisterStudent(tournamentId: string, userId: string): Promise<void> {
    this.validateObjectId(tournamentId, 'tournamentId');

    const student = await StudentProfile.findOne({ userId });
    if (!student) {
      throw createTournamentError('Student profile not found', 404);
    }

    await this.runWithTournamentLock(tournamentId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      if (
        tournament.status !== 'REGISTRATION_OPEN' &&
        tournament.status !== 'REGISTRATION_CLOSED'
      ) {
        throw createTournamentError(
          `Cannot unregister when tournament is ${tournament.status}`,
          400
        );
      }

      const deleted = await TournamentParticipant.findOneAndDelete({
        tournamentId: tournament._id,
        studentId: student._id,
      });

      if (!deleted) {
        throw createTournamentError('You are not registered in this tournament', 404);
      }
    });
  }

  /**
   * Start tournament, close registration, and generate deterministic single-elimination bracket
   */
  static async startTournament(tournamentId: string): Promise<{
    tournament: ITournament;
    matches: ITournamentMatch[];
  }> {
    this.validateObjectId(tournamentId, 'tournamentId');

    return this.runWithTournamentLock(tournamentId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      this.assertValidTransition(tournament.status, 'IN_PROGRESS');

      const existingMatchCount = await TournamentMatch.countDocuments({
        tournamentId: tournament._id,
      });
      if (existingMatchCount > 0) {
        throw createTournamentError('Tournament bracket has already been generated', 400);
      }

      const participants = await TournamentParticipant.find({
        tournamentId: tournament._id,
      }).populate('studentId', 'chessRating displayName');

      if (participants.length < 2) {
        throw createTournamentError(
          'At least 2 registered students are required to start the tournament',
          400
        );
      }

      // Deterministic seeding: higher chessRating first, tiebroken by earliest joinedAt
      const sortedParticipants = [...participants].sort((a, b) => {
        const ratingA =
          (a.studentId as unknown as { chessRating?: number })?.chessRating ?? 500;
        const ratingB =
          (b.studentId as unknown as { chessRating?: number })?.chessRating ?? 500;
        if (ratingB !== ratingA) return ratingB - ratingA;
        const timeDiff = a.joinedAt.getTime() - b.joinedAt.getTime();
        if (timeDiff !== 0) return timeDiff;
        return a._id.toString().localeCompare(b._id.toString());
      });

      const n = sortedParticipants.length;
      let bracketSize = 2;
      while (bracketSize < n) {
        bracketSize *= 2;
      }
      const totalRounds = Math.log2(bracketSize);

      // Atomic transition guard preventing concurrent duplicate starts
      const lockedTournament = await Tournament.findOneAndUpdate(
        {
          _id: tournament._id,
          status: { $in: ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED'] },
        },
        {
          $set: {
            status: 'IN_PROGRESS',
            currentRound: 1,
            totalRounds,
            registrationEndAt:
              tournament.status === 'REGISTRATION_OPEN' ? new Date() : tournament.registrationEndAt,
          },
        },
        { new: true }
      );

      if (!lockedTournament) {
        throw createTournamentError('Tournament has already started or cannot be started', 400);
      }

      // Persist deterministic seeds and mark participants ACTIVE
      await Promise.all(
        sortedParticipants.map((p, idx) =>
          TournamentParticipant.updateOne(
            { _id: p._id },
            { $set: { seed: idx + 1, status: 'ACTIVE' } }
          )
        )
      );

      // Build bracket matches top-down (from Final round down to Round 1)
      const createdByRound = new Map<number, ITournamentMatch[]>();
      const allCreatedMatches: ITournamentMatch[] = [];

      for (let round = totalRounds; round >= 1; round--) {
        const matchesInRound = Math.pow(2, totalRounds - round);
        const roundMatches: ITournamentMatch[] = [];
        const nextRoundMatches = createdByRound.get(round + 1) || [];

        if (round > 1) {
          for (let m = 1; m <= matchesInRound; m++) {
            const nextMatch = nextRoundMatches[Math.ceil(m / 2) - 1] || null;
            const nextSlot: 1 | 2 | null = nextMatch ? (m % 2 === 1 ? 1 : 2) : null;

            const matchDoc = await TournamentMatch.create({
              tournamentId: tournament._id,
              round,
              matchNumber: m,
              player1Id: null,
              player2Id: null,
              whitePlayerId: null,
              blackPlayerId: null,
              gameId: null,
              winnerId: null,
              nextMatchId: nextMatch?._id || null,
              nextMatchSlot: nextSlot,
              result: '*',
              status: 'PENDING',
            });

            roundMatches.push(matchDoc);
            allCreatedMatches.push(matchDoc);
          }
        } else {
          // Round 1: Populate seeded participants & handle BYEs deterministically
          const seedPairs = generateSeedPairs(bracketSize);
          const round2Updates = new Map<
            string,
            { player1Id?: Types.ObjectId; player2Id?: Types.ObjectId }
          >();

          for (let idx = 0; idx < seedPairs.length; idx++) {
            const m = idx + 1;
            const [seed1, seed2] = seedPairs[idx];
            const p1Doc = sortedParticipants[seed1 - 1] || null;
            const p2Doc = sortedParticipants[seed2 - 1] || null;

            const p1StudentId = p1Doc
              ? ((p1Doc.studentId as unknown as { _id?: Types.ObjectId })?._id ||
                  p1Doc.studentId)
              : null;
            const p2StudentId = p2Doc
              ? ((p2Doc.studentId as unknown as { _id?: Types.ObjectId })?._id ||
                  p2Doc.studentId)
              : null;

            const nextMatch = nextRoundMatches[Math.ceil(m / 2) - 1] || null;
            const nextSlot: 1 | 2 | null = nextMatch ? (m % 2 === 1 ? 1 : 2) : null;

            const isBye = Boolean(p1StudentId && !p2StudentId);

            const matchDoc = await TournamentMatch.create({
              tournamentId: tournament._id,
              round: 1,
              matchNumber: m,
              player1Id: p1StudentId,
              player2Id: p2StudentId,
              whitePlayerId: p1StudentId,
              blackPlayerId: p2StudentId,
              gameId: null,
              winnerId: isBye ? p1StudentId : null,
              nextMatchId: nextMatch?._id || null,
              nextMatchSlot: nextSlot,
              result: isBye ? 'BYE' : '*',
              status: isBye ? 'BYE' : 'READY',
              completedAt: isBye ? new Date() : null,
            });

            roundMatches.push(matchDoc);
            allCreatedMatches.push(matchDoc);

            // Auto-advance BYE recipient into Round 2 without creating a playable Game
            if (isBye && p1StudentId && nextMatch && nextSlot) {
              const nmId = nextMatch._id.toString();
              const existingUpdate = round2Updates.get(nmId) || {};
              if (nextSlot === 1) {
                existingUpdate.player1Id = p1StudentId;
              } else {
                existingUpdate.player2Id = p1StudentId;
              }
              round2Updates.set(nmId, existingUpdate);
            }
          }

          // Apply Round 2 updates from Round 1 BYEs and mark READY if both slots filled
          for (const [nmId, update] of round2Updates.entries()) {
            const setFields: Record<string, unknown> = {};
            if (update.player1Id) {
              setFields.player1Id = update.player1Id;
              setFields.whitePlayerId = update.player1Id;
            }
            if (update.player2Id) {
              setFields.player2Id = update.player2Id;
              setFields.blackPlayerId = update.player2Id;
            }

            const updatedNext = await TournamentMatch.findByIdAndUpdate(
              nmId,
              { $set: setFields },
              { new: true }
            );

            if (updatedNext && updatedNext.player1Id && updatedNext.player2Id) {
              updatedNext.status = 'READY';
              await updatedNext.save();
            }
          }
        }

        createdByRound.set(round, roundMatches);
      }

      // Ensure currentRound reflects earliest round with non-completed matches
      await this.syncTournamentCurrentRound(lockedTournament._id);
      const finalMatches = await TournamentMatch.find({ tournamentId: tournament._id }).sort({
        round: 1,
        matchNumber: 1,
      });

      const refreshedTournament = await Tournament.findById(tournament._id);

      return {
        tournament: refreshedTournament || lockedTournament,
        matches: finalMatches,
      };
    });
  }

  /**
   * Cancel tournament (not permitted once COMPLETED)
   */
  static async cancelTournament(tournamentId: string): Promise<ITournament> {
    this.validateObjectId(tournamentId, 'tournamentId');

    return this.runWithTournamentLock(tournamentId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      this.assertValidTransition(tournament.status, 'CANCELLED');
      tournament.status = 'CANCELLED';
      await tournament.save();
      return tournament;
    });
  }

  /**
   * Start or fetch active multiplayer Game for a READY / IN_PROGRESS TournamentMatch.
   * Only the two assigned players may start/join the match. Idempotent against concurrent clicks.
   */
  static async startMatchGame(
    tournamentId: string,
    matchId: string,
    userId: string
  ): Promise<{ match: ITournamentMatch; game: IGame }> {
    this.validateObjectId(tournamentId, 'tournamentId');
    this.validateObjectId(matchId, 'matchId');

    const student = await StudentProfile.findOne({ userId });
    if (!student) {
      throw createTournamentError('Only registered student participants can play tournament matches', 403);
    }

    return this.runWithMatchLock(matchId, async () => {
      const tournament = await Tournament.findById(tournamentId);
      if (!tournament) {
        throw createTournamentError('Tournament not found', 404);
      }

      if (tournament.status !== 'IN_PROGRESS') {
        throw createTournamentError(
          `Tournament is not active (status: ${tournament.status})`,
          400
        );
      }

      const match = await TournamentMatch.findOne({
        _id: matchId,
        tournamentId: tournament._id,
      });
      if (!match) {
        throw createTournamentError('Tournament match not found', 404);
      }

      const isPlayer1 = match.player1Id?.toString() === student._id.toString();
      const isPlayer2 = match.player2Id?.toString() === student._id.toString();

      if (!isPlayer1 && !isPlayer2) {
        throw createTournamentError(
          'Access denied: You are not assigned to this tournament match',
          403
        );
      }

      if (match.status === 'COMPLETED' || match.status === 'BYE') {
        throw createTournamentError('Completed tournament matches cannot be replayed', 400);
      }

      if (match.status === 'PENDING' || !match.player1Id || !match.player2Id) {
        throw createTournamentError('Match is waiting for an opponent from the previous round', 400);
      }

      // If game already exists for this match, return it idempotently
      if (match.gameId) {
        const existingGame = await Game.findById(match.gameId);
        if (existingGame) {
          return { match, game: existingGame };
        }
      }

      // Resolve User IDs for both StudentProfiles
      const [p1Profile, p2Profile] = await Promise.all([
        StudentProfile.findById(match.player1Id),
        StudentProfile.findById(match.player2Id),
      ]);

      if (!p1Profile || !p2Profile) {
        throw createTournamentError('Tournament match player profiles not found', 404);
      }

      const { initialMinutes, incrementSeconds } = parseTimeControl(tournament.timeControl);

      const newGame = await GameService.createMultiplayerGame({
        whitePlayerId: p1Profile.userId.toString(),
        blackPlayerId: p2Profile.userId.toString(),
        initialMinutes,
        incrementSeconds,
        tournamentId: tournament._id.toString(),
      });

      const updatedMatch = await TournamentMatch.findOneAndUpdate(
        {
          _id: match._id,
          status: 'READY',
          gameId: null,
        },
        {
          $set: {
            gameId: newGame._id,
            whitePlayerId: match.player1Id,
            blackPlayerId: match.player2Id,
            status: 'IN_PROGRESS',
          },
        },
        { new: true }
      );

      if (!updatedMatch) {
        // Another concurrent request created the game; discard unused game and return winner
        await Game.deleteOne({ _id: newGame._id });
        const latestMatch = await TournamentMatch.findById(match._id);
        if (latestMatch?.gameId) {
          const existingGame = await Game.findById(latestMatch.gameId);
          if (existingGame) {
            return { match: latestMatch, game: existingGame };
          }
        }
        throw createTournamentError('Match could not be started', 409);
      }

      return { match: updatedMatch, game: newGame };
    });
  }

  /**
   * Idempotently propagate completed tournament Game result into TournamentMatch,
   * advance winner in the single-elimination bracket, and crown Champion on Final completion.
   */
  static async handleGameCompleted(game: IGame): Promise<void> {
    if (!game.tournamentId || game.result === 'IN_PROGRESS') {
      return;
    }

    const tournamentIdStr = game.tournamentId.toString();

    await this.runWithTournamentLock(tournamentIdStr, async () => {
      const tournament = await Tournament.findById(game.tournamentId);
      if (!tournament || tournament.status !== 'IN_PROGRESS') {
        return;
      }

      const match = await TournamentMatch.findOne({
        tournamentId: tournament._id,
        gameId: game._id,
      });

      if (!match || match.status === 'COMPLETED' || match.status === 'BYE') {
        return;
      }

      if (!match.whitePlayerId || !match.blackPlayerId) {
        return;
      }

      // Server-authoritative winner determination from Game.result
      let winnerStudentId: Types.ObjectId;
      let loserStudentId: Types.ObjectId;
      let resultNotation: string;

      if (game.result === 'WHITE_WON') {
        winnerStudentId = match.whitePlayerId;
        loserStudentId = match.blackPlayerId;
        resultNotation = '1-0';
      } else if (game.result === 'BLACK_WON') {
        winnerStudentId = match.blackPlayerId;
        loserStudentId = match.whitePlayerId;
        resultNotation = '0-1';
      } else {
        // Single-elimination draw tiebreak (Armageddon draw odds: Black advances deterministically)
        winnerStudentId = match.blackPlayerId;
        loserStudentId = match.whitePlayerId;
        resultNotation = '1/2-1/2*';
      }

      // Atomic conditional update prevents duplicate advancement on repeated events
      const completedMatch = await TournamentMatch.findOneAndUpdate(
        {
          _id: match._id,
          status: { $in: ['READY', 'IN_PROGRESS'] },
        },
        {
          $set: {
            status: 'COMPLETED',
            winnerId: winnerStudentId,
            result: resultNotation,
            completedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!completedMatch) {
        return;
      }

      // Update participant tournament stats
      await Promise.all([
        TournamentParticipant.updateOne(
          { tournamentId: tournament._id, studentId: winnerStudentId },
          {
            $inc: { wins: 1, matchesPlayed: 1, score: 1 },
            $set: { status: completedMatch.nextMatchId ? 'ACTIVE' : 'CHAMPION' },
          }
        ),
        TournamentParticipant.updateOne(
          { tournamentId: tournament._id, studentId: loserStudentId },
          {
            $inc: { matchesPlayed: 1 },
            $set: {
              status: 'ELIMINATED',
              eliminatedInRound: completedMatch.round,
            },
          }
        ),
      ]);

      if (completedMatch.nextMatchId && completedMatch.nextMatchSlot) {
        // Advance winner into next round match
        const setNextFields: Record<string, unknown> =
          completedMatch.nextMatchSlot === 1
            ? { player1Id: winnerStudentId, whitePlayerId: winnerStudentId }
            : { player2Id: winnerStudentId, blackPlayerId: winnerStudentId };

        const updatedNext = await TournamentMatch.findByIdAndUpdate(
          completedMatch.nextMatchId,
          { $set: setNextFields },
          { new: true }
        );

        if (
          updatedNext &&
          updatedNext.player1Id &&
          updatedNext.player2Id &&
          updatedNext.status === 'PENDING'
        ) {
          await TournamentMatch.findOneAndUpdate(
            { _id: updatedNext._id, status: 'PENDING' },
            { $set: { status: 'READY' } }
          );
        }

        await this.syncTournamentCurrentRound(tournament._id);
      } else {
        // Final match completed -> Crown Tournament Champion
        await Tournament.findOneAndUpdate(
          { _id: tournament._id, status: 'IN_PROGRESS' },
          {
            $set: {
              status: 'COMPLETED',
              winnerId: winnerStudentId,
              completedAt: new Date(),
              currentRound: completedMatch.round,
            },
          }
        );

        // Compute and persist final ranks
        await this.assignFinalStandingsRanks(tournament._id);

        // Award idempotent +100 XP Tournament Champion bonus
        await GamificationService.awardXp(
          winnerStudentId,
          100,
          `Tournament Champion: ${tournament.name}`,
          'TOURNAMENT_CHAMPION',
          tournament._id.toString()
        );

        try {
          await MasteryService.recordTournamentChampion({
            studentId: winnerStudentId,
            tournamentId: tournament._id.toString(),
            tournamentName: tournament.name,
          });
        } catch (adaptiveErr) {
          console.error('[Adaptive] Tournament champion mastery error:', adaptiveErr);
        }
      }
    });
  }

  private static async syncTournamentCurrentRound(tournamentId: Types.ObjectId): Promise<void> {
    const activeMatch = await TournamentMatch.findOne({
      tournamentId,
      status: { $in: ['PENDING', 'READY', 'IN_PROGRESS'] },
    }).sort({ round: 1, matchNumber: 1 });

    if (activeMatch) {
      await Tournament.updateOne(
        { _id: tournamentId },
        { $set: { currentRound: activeMatch.round } }
      );
    }
  }

  private static async assignFinalStandingsRanks(tournamentId: Types.ObjectId): Promise<void> {
    const participants = await TournamentParticipant.find({ tournamentId });
    const sorted = this.sortStandingsParticipants(participants);

    await Promise.all(
      sorted.map((p, idx) =>
        TournamentParticipant.updateOne({ _id: p._id }, { $set: { rank: idx + 1 } })
      )
    );
  }

  private static sortStandingsParticipants(
    participants: ITournamentParticipant[]
  ): ITournamentParticipant[] {
    const getStageScore = (p: ITournamentParticipant): number => {
      if (p.status === 'CHAMPION') return 10000;
      if (p.status === 'ACTIVE') return 5000;
      if (p.status === 'ELIMINATED') return p.eliminatedInRound ?? 1;
      return 0; // REGISTERED
    };

    return [...participants].sort((a, b) => {
      const stageDiff = getStageScore(b) - getStageScore(a);
      if (stageDiff !== 0) return stageDiff;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (a.losses !== b.losses) return a.losses - b.losses;
      return a.joinedAt.getTime() - b.joinedAt.getTime();
    });
  }

  /**
   * Fetch registered participants with safe public identity fields
   */
  static async getParticipants(tournamentId: string) {
    this.validateObjectId(tournamentId, 'tournamentId');
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) {
      throw createTournamentError('Tournament not found', 404);
    }

    const participants = await TournamentParticipant.find({ tournamentId: tournament._id }).sort({
      seed: 1,
      joinedAt: 1,
    });

    const playerMap = await this.getSafePlayerMap(participants.map((p) => p.studentId));

    return participants.map((p) => ({
      _id: p._id.toString(),
      tournamentId: p.tournamentId.toString(),
      seed: p.seed,
      status: p.status,
      wins: p.wins,
      losses: p.losses,
      matchesPlayed: p.matchesPlayed,
      rank: p.rank,
      joinedAt: p.joinedAt,
      player: playerMap.get(p.studentId.toString()) || null,
    }));
  }

  /**
   * Fetch matches for a tournament (with optional round/status filters)
   */
  static async getMatches(tournamentId: string, round?: number, status?: string) {
    this.validateObjectId(tournamentId, 'tournamentId');
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) {
      throw createTournamentError('Tournament not found', 404);
    }

    const query: Record<string, unknown> = { tournamentId: tournament._id };
    if (round && !Number.isNaN(round)) query.round = round;
    if (status) query.status = status;

    const matches = await TournamentMatch.find(query).sort({ round: 1, matchNumber: 1 });
    const studentIds: Types.ObjectId[] = [];
    for (const m of matches) {
      if (m.player1Id) studentIds.push(m.player1Id);
      if (m.player2Id) studentIds.push(m.player2Id);
      if (m.winnerId) studentIds.push(m.winnerId);
    }

    const playerMap = await this.getSafePlayerMap(studentIds);

    return matches.map((m) => ({
      _id: m._id.toString(),
      tournamentId: m.tournamentId.toString(),
      round: m.round,
      matchNumber: m.matchNumber,
      gameId: m.gameId ? m.gameId.toString() : null,
      result: m.result,
      status: m.status,
      nextMatchId: m.nextMatchId ? m.nextMatchId.toString() : null,
      nextMatchSlot: m.nextMatchSlot,
      completedAt: m.completedAt,
      player1: m.player1Id ? playerMap.get(m.player1Id.toString()) || null : null,
      player2: m.player2Id ? playerMap.get(m.player2Id.toString()) || null : null,
      winner: m.winnerId ? playerMap.get(m.winnerId.toString()) || null : null,
    }));
  }

  /**
   * Fetch full structured Single-Elimination bracket grouped by round
   */
  static async getBracket(tournamentId: string) {
    this.validateObjectId(tournamentId, 'tournamentId');
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) {
      throw createTournamentError('Tournament not found', 404);
    }

    const matches = await this.getMatches(tournamentId);
    const totalRounds =
      tournament.totalRounds ||
      (matches.length > 0 ? Math.max(...matches.map((m) => m.round)) : 0);

    const roundsMap = new Map<number, typeof matches>();
    for (const m of matches) {
      const list = roundsMap.get(m.round) || [];
      list.push(m);
      roundsMap.set(m.round, list);
    }

    const rounds = Array.from(roundsMap.entries())
      .sort(([rA], [rB]) => rA - rB)
      .map(([round, roundMatches]) => ({
        round,
        label: getRoundLabel(round, totalRounds),
        matches: roundMatches,
      }));

    const winnerMap = tournament.winnerId
      ? await this.getSafePlayerMap([tournament.winnerId])
      : new Map();

    return {
      tournamentId: tournament._id.toString(),
      name: tournament.name,
      status: tournament.status,
      format: tournament.format,
      currentRound: tournament.currentRound,
      totalRounds,
      winner: tournament.winnerId ? winnerMap.get(tournament.winnerId.toString()) || null : null,
      rounds,
    };
  }

  /**
   * Compute and return Single-Elimination Standings
   */
  static async getStandings(tournamentId: string) {
    this.validateObjectId(tournamentId, 'tournamentId');
    const tournament = await Tournament.findById(tournamentId);
    if (!tournament) {
      throw createTournamentError('Tournament not found', 404);
    }

    const participants = await TournamentParticipant.find({ tournamentId: tournament._id });
    const sorted = this.sortStandingsParticipants(participants);
    const playerMap = await this.getSafePlayerMap(sorted.map((p) => p.studentId));

    return sorted.map((p, idx) => ({
      rank: p.rank ?? idx + 1,
      studentId: p.studentId.toString(),
      player: playerMap.get(p.studentId.toString()) || null,
      seed: p.seed,
      matches: p.matchesPlayed,
      wins: p.wins,
      losses: p.losses,
      eliminatedInRound: p.eliminatedInRound,
      status: p.status,
    }));
  }
}
