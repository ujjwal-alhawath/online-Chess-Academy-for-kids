import http from 'http';
import { AddressInfo } from 'net';
import { io as ClientSocket, Socket as ClientSocketType } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config } from '../config/env';
import {
  User,
  StudentProfile,
  TeacherProfile,
  ParentProfile,
  Tournament,
  TournamentParticipant,
  TournamentMatch,
  Game,
  XpTransaction,
  StudentBadge,
} from '../models';
import { generateToken } from '../utils/jwt';
import { GameService } from '../services/game.service';
import { TournamentService } from '../services/tournament.service';
import { GameRoomManager } from '../socket/game-room.manager';
import { httpServer } from '../server';
import { GameEndedPayload } from '../types/socket.types';

let testsPassed = 0;
let testsFailed = 0;

function recordTest(name: string, condition: boolean, extraInfo?: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${name}${extraInfo ? ` (${extraInfo})` : ''}`);
    testsFailed++;
  }
}

async function runPhase8Verification() {
  console.log('\n=== KIDS CHESS ACADEMY: PHASE 8 TOURNAMENT SYSTEM VERIFICATION ===\n');

  let server: http.Server | null = null;
  let baseUrl = '';
  let socketUrl = '';

  const createdTournamentIds: string[] = [];
  const createdGameIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const clientSockets: ClientSocketType[] = [];

  const createSocket = (token: string): ClientSocketType => {
    const s = ClientSocket(socketUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    clientSockets.push(s);
    return s;
  };

  try {
    await connectDatabase();

    server = httpServer.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    socketUrl = baseUrl;
    console.log(`[Test Server] Running on ephemeral port: ${addr.port}`);

    const ts = Date.now();

    // Create privileged + non-privileged accounts
    const adminUser = await User.create({
      username: `p8_admin_${ts}`,
      passwordHash: 'dummy',
      role: 'ADMIN',
    });
    createdUserIds.push(adminUser._id.toString());

    const teacherUser = await User.create({
      username: `p8_teacher_${ts}`,
      passwordHash: 'dummy',
      role: 'TEACHER',
    });
    createdUserIds.push(teacherUser._id.toString());
    await TeacherProfile.create({ userId: teacherUser._id, displayName: 'Coach P8' });

    const parentUser = await User.create({
      username: `p8_parent_${ts}`,
      passwordHash: 'dummy',
      role: 'PARENT',
    });
    createdUserIds.push(parentUser._id.toString());
    await ParentProfile.create({ userId: parentUser._id, displayName: 'Parent P8' });

    // Create 8 student accounts for bracket tests (ratings 1000 down to 300)
    const students: Array<{
      userId: string;
      studentId: string;
      token: string;
      displayName: string;
      rating: number;
    }> = [];

    for (let i = 0; i < 8; i++) {
      const u = await User.create({
        username: `p8_stu_${i + 1}_${ts}`,
        email: `p8_stu_${i + 1}_${ts}@academy.test`,
        passwordHash: 'dummy',
        role: 'STUDENT',
      });
      const prof = await StudentProfile.create({
        userId: u._id,
        displayName: `Player ${i + 1}`,
        chessRating: 1000 - i * 80,
        parentLinkCode: `P8LINK${i}${ts.toString().slice(-3)}`,
        xp: 0,
        level: 1,
      });
      createdUserIds.push(u._id.toString());
      createdStudentIds.push(prof._id.toString());
      students.push({
        userId: u._id.toString(),
        studentId: prof._id.toString(),
        token: generateToken({ userId: u._id.toString(), role: 'STUDENT' }),
        displayName: prof.displayName,
        rating: prof.chessRating,
      });
    }

    const adminToken = generateToken({ userId: adminUser._id.toString(), role: 'ADMIN' });
    const teacherToken = generateToken({ userId: teacherUser._id.toString(), role: 'TEACHER' });
    const parentToken = generateToken({ userId: parentUser._id.toString(), role: 'PARENT' });

    const apiReq = async (
      path: string,
      method: string = 'GET',
      token?: string,
      body?: Record<string, unknown>
    ) => {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Cookie: `${config.cookieName}=${token}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = (await res.json()) as Record<string, unknown>;
      return { status: res.status, data };
    };

    // ====================================================
    // TEST SUITE 8.1: Creation, RBAC & Lifecycle Transitions
    // ====================================================
    console.log('\n[Test Suite 8.1] Tournament Creation, RBAC & Lifecycle:');

    const anonRes = await apiReq('/api/tournaments', 'POST', undefined, { name: 'Unauth Cup' });
    recordTest('Unauthenticated tournament creation rejected with 401', anonRes.status === 401);

    const stuCreateRes = await apiReq('/api/tournaments', 'POST', students[0].token, {
      name: 'Student Hack Cup',
    });
    recordTest('STUDENT role rejected from creating tournaments with 403', stuCreateRes.status === 403);

    const parentCreateRes = await apiReq('/api/tournaments', 'POST', parentToken, {
      name: 'Parent Cup',
    });
    recordTest('PARENT role rejected from creating tournaments with 403', parentCreateRes.status === 403);

    const teacherCreateRes = await apiReq('/api/tournaments', 'POST', teacherToken, {
      name: 'Teacher Rapid Cup',
      maxParticipants: 4,
      timeControl: '10+0',
      status: 'REGISTRATION_OPEN',
    });
    const teacherTourney = teacherCreateRes.data.tournament as { _id: string; status: string };
    if (teacherTourney?._id) createdTournamentIds.push(teacherTourney._id);
    recordTest(
      'TEACHER role permitted to create tournament (201)',
      teacherCreateRes.status === 201 && teacherTourney.status === 'REGISTRATION_OPEN'
    );

    const adminCreateRes = await apiReq('/api/tournaments', 'POST', adminToken, {
      name: 'Admin Championship Cup',
      description: 'Official Phase 8 verification cup',
      maxParticipants: 4,
      timeControl: '10+0',
      status: 'DRAFT',
    });
    const mainTourney = adminCreateRes.data.tournament as { _id: string; status: string };
    createdTournamentIds.push(mainTourney._id);
    recordTest(
      'ADMIN creates tournament in DRAFT status (201)',
      adminCreateRes.status === 201 && mainTourney.status === 'DRAFT'
    );

    // Invalid transition: cannot start a DRAFT tournament directly
    const startDraftRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/start`,
      'POST',
      adminToken
    );
    recordTest('Invalid transition DRAFT -> IN_PROGRESS rejected with 400', startDraftRes.status === 400);

    // Student cannot start/cancel/open registration
    const stuOpenRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/open-registration`,
      'POST',
      students[0].token
    );
    recordTest('STUDENT cannot open registration (403)', stuOpenRes.status === 403);

    const openRegRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/open-registration`,
      'POST',
      adminToken
    );
    recordTest(
      'ADMIN opens registration (DRAFT -> REGISTRATION_OPEN)',
      openRegRes.status === 200 &&
        (openRegRes.data.tournament as { status: string }).status === 'REGISTRATION_OPEN'
    );

    // ====================================================
    // TEST SUITE 8.2: Registration, Duplicates, Capacity & Concurrency
    // ====================================================
    console.log('\n[Test Suite 8.2] Registration, Limits & Concurrency:');

    const teacherRegRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/register`,
      'POST',
      teacherToken
    );
    recordTest('Non-student role rejected from registering with 403', teacherRegRes.status === 403);

    // Register Student 1 & test concurrent duplicate registration
    const [reg1a, reg1b] = await Promise.all([
      apiReq(`/api/tournaments/${mainTourney._id}/register`, 'POST', students[0].token),
      apiReq(`/api/tournaments/${mainTourney._id}/register`, 'POST', students[0].token),
    ]);
    const regStatuses = [reg1a.status, reg1b.status].sort();
    recordTest(
      'Concurrent duplicate registration allows 1 success (201) and rejects duplicate (409)',
      regStatuses[0] === 201 && regStatuses[1] === 409
    );

    // Unregister and re-register works cleanly
    const unregRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/unregister`,
      'POST',
      students[0].token
    );
    recordTest('Student unregister works while registration open', unregRes.status === 200);

    // Insufficient players (< 2) cannot start tournament
    await apiReq(`/api/tournaments/${mainTourney._id}/register`, 'POST', students[0].token);
    const startOneRes = await apiReq(`/api/tournaments/${mainTourney._id}/start`, 'POST', adminToken);
    recordTest('Cannot start tournament with fewer than 2 players (400)', startOneRes.status === 400);

    // Fill maxParticipants (4) and verify capacity limit under concurrency
    await Promise.all([
      apiReq(`/api/tournaments/${mainTourney._id}/register`, 'POST', students[1].token),
      apiReq(`/api/tournaments/${mainTourney._id}/register`, 'POST', students[2].token),
      apiReq(`/api/tournaments/${mainTourney._id}/register`, 'POST', students[3].token),
    ]);
    const overCapRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/register`,
      'POST',
      students[4].token
    );
    recordTest('Registration rejected when maxParticipants reached (400)', overCapRes.status === 400);

    // Close registration blocks new registration
    await apiReq(`/api/tournaments/${teacherTourney._id}/close-registration`, 'POST', teacherToken);
    const closedRegRes = await apiReq(
      `/api/tournaments/${teacherTourney._id}/register`,
      'POST',
      students[5].token
    );
    recordTest('Registration rejected after REGISTRATION_CLOSED (400)', closedRegRes.status === 400);

    // Cancel tournament works on non-completed tournament and blocks registration
    const cancelRes = await apiReq(
      `/api/tournaments/${teacherTourney._id}/cancel`,
      'POST',
      teacherToken
    );
    const regCancelledRes = await apiReq(
      `/api/tournaments/${teacherTourney._id}/register`,
      'POST',
      students[5].token
    );
    recordTest(
      'Cancelled tournament rejects registration (400)',
      cancelRes.status === 200 && regCancelledRes.status === 400
    );

    // ====================================================
    // TEST SUITE 8.3: Concurrent Start, Bracket Generation & Security
    // ====================================================
    console.log('\n[Test Suite 8.3] Concurrent Start & Match Security:');

    const [startA, startB] = await Promise.all([
      apiReq(`/api/tournaments/${mainTourney._id}/start`, 'POST', adminToken),
      apiReq(`/api/tournaments/${mainTourney._id}/start`, 'POST', adminToken),
    ]);
    const startCodes = [startA.status, startB.status].sort();
    const totalMatchesCreated = await TournamentMatch.countDocuments({
      tournamentId: mainTourney._id,
    });
    recordTest(
      'Concurrent tournament start succeeds once (200) and rejects duplicate (400) with 3 matches',
      startCodes[0] === 200 && startCodes[1] === 400 && totalMatchesCreated === 3
    );

    // Verify privacy: no sensitive personal fields in participants / bracket / standings
    const [partRes, bracketRes, standRes] = await Promise.all([
      apiReq(`/api/tournaments/${mainTourney._id}/participants`, 'GET', students[0].token),
      apiReq(`/api/tournaments/${mainTourney._id}/bracket`, 'GET', students[0].token),
      apiReq(`/api/tournaments/${mainTourney._id}/standings`, 'GET', students[0].token),
    ]);
    const rawPrivacyStr = JSON.stringify({
      p: partRes.data,
      b: bracketRes.data,
      s: standRes.data,
    });
    recordTest(
      'Sensitive fields (email, passwordHash, parentLinkCode) omitted from tournament APIs',
      !rawPrivacyStr.includes('@academy.test') &&
        !rawPrivacyStr.includes('passwordHash') &&
        !rawPrivacyStr.includes('P8LINK')
    );

    // ====================================================
    // TEST SUITE 8.4: Real-Time Socket.IO Match, Security & Advancement
    // ====================================================
    console.log('\n[Test Suite 8.4] Real-Time Match Integration, Security & Idempotency:');

    const sfMatches = await TournamentMatch.find({
      tournamentId: mainTourney._id,
      round: 1,
    }).sort({ matchNumber: 1 });

    const sf1 = sfMatches[0];
    const sf2 = sfMatches[1];

    const sf1P1 = students.find((s) => s.studentId === sf1.player1Id?.toString())!;
    const sf1P2 = students.find((s) => s.studentId === sf1.player2Id?.toString())!;
    const sf2P1 = students.find((s) => s.studentId === sf2.player1Id?.toString())!;
    const sf2P2 = students.find((s) => s.studentId === sf2.player2Id?.toString())!;
    const outsider = students[6];

    // Non-assigned student cannot start/join SF1
    const outsiderStartRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/matches/${sf1._id}/start`,
      'POST',
      outsider.token
    );
    recordTest(
      'Non-assigned student rejected from starting another player’s tournament match (403)',
      outsiderStartRes.status === 403
    );

    // Concurrent startMatchGame calls return the exact same Game (no duplicate games!)
    const [mg1, mg2] = await Promise.all([
      apiReq(
        `/api/tournaments/${mainTourney._id}/matches/${sf1._id}/start`,
        'POST',
        sf1P1.token
      ),
      apiReq(
        `/api/tournaments/${mainTourney._id}/matches/${sf1._id}/start`,
        'POST',
        sf1P2.token
      ),
    ]);
    const sf1GameId = (mg1.data.game as { _id: string })._id;
    createdGameIds.push(sf1GameId);
    const gamesForSf1Count = await Game.countDocuments({ _id: sf1GameId });
    recordTest(
      'Concurrent startMatchGame returns single shared Game idempotently',
      mg1.status === 200 &&
        mg2.status === 200 &&
        sf1GameId === (mg2.data.game as { _id: string })._id &&
        gamesForSf1Count === 1
    );

    // Socket.IO room isolation & live Scholar's Mate gameplay
    const sock1 = createSocket(sf1P1.token);
    const sock2 = createSocket(sf1P2.token);
    const sockOutsider = createSocket(outsider.token);
    await Promise.all([
      new Promise<void>((r) => sock1.on('connect', () => r())),
      new Promise<void>((r) => sock2.on('connect', () => r())),
      new Promise<void>((r) => sockOutsider.on('connect', () => r())),
    ]);

    const outsiderJoinRes = await new Promise<{ success: boolean; error?: string }>((resolve) => {
      sockOutsider.emit(
        'game:join',
        { gameId: sf1GameId },
        (res: { success: boolean; error?: string }) => resolve(res)
      );
    });
    recordTest(
      'Outsider blocked from joining tournament Game Socket.IO room',
      outsiderJoinRes.success === false && Boolean(outsiderJoinRes.error?.includes('not a participant'))
    );

    await Promise.all([
      new Promise((r) => sock1.emit('game:join', { gameId: sf1GameId }, r)),
      new Promise((r) => sock2.emit('game:join', { gameId: sf1GameId }, r)),
    ]);

    const playMove = (sock: ClientSocketType, gameId: string, from: string, to: string) =>
      new Promise<void>((resolve) => {
        sock.once('game:moveAccepted', () => resolve());
        sock.emit('game:move', { gameId, from, to });
      });

    await playMove(sock1, sf1GameId, 'e2', 'e4');
    await playMove(sock2, sf1GameId, 'e7', 'e5');
    await playMove(sock1, sf1GameId, 'f1', 'c4');
    await playMove(sock2, sf1GameId, 'b8', 'c6');
    await playMove(sock1, sf1GameId, 'd1', 'h5');
    await playMove(sock2, sf1GameId, 'g8', 'f6');

    const mateEndPromise = new Promise<GameEndedPayload>((resolve) => {
      sock2.once('game:ended', (data) => resolve(data));
    });
    sock1.emit('game:move', { gameId: sf1GameId, from: 'h5', to: 'f7' });
    const sf1Ended = await mateEndPromise;

    recordTest(
      'Tournament match concludes over Socket.IO with authoritative CHECKMATE',
      sf1Ended.result === 'WHITE_WON' && sf1Ended.terminationReason === 'CHECKMATE'
    );

    // Rematch on completed tournament match rejected
    const rematchErrPromise = new Promise<{ message: string }>((resolve) => {
      sock1.once('game:error', (e) => resolve(e));
    });
    sock1.emit('rematch:request', { gameId: sf1GameId });
    const rematchErr = await rematchErrPromise;
    recordTest(
      'Rematch blocked on completed tournament game (cannot be replayed)',
      rematchErr.message.includes('cannot be replayed')
    );

    // Verify SF1 updated & SF1 winner advanced to Final
    const completedSf1 = await TournamentMatch.findById(sf1._id);
    const finalMatchAfterSf1 = await TournamentMatch.findById(sf1.nextMatchId);
    recordTest(
      'SF1 completed and winner advanced into Final slot 1',
      completedSf1?.status === 'COMPLETED' &&
        completedSf1?.winnerId?.toString() === sf1P1.studentId &&
        finalMatchAfterSf1?.player1Id?.toString() === sf1P1.studentId &&
        finalMatchAfterSf1?.status === 'PENDING'
    );

    // Duplicate completion / advancement idempotency check
    const sf1GameDoc = await Game.findById(sf1GameId);
    const xpCountBefore = await XpTransaction.countDocuments({ sourceId: sf1GameId });
    const p1PartBefore = await TournamentParticipant.findOne({
      tournamentId: mainTourney._id,
      studentId: sf1P1.studentId,
    });
    await TournamentService.handleGameCompleted(sf1GameDoc!);
    await TournamentService.handleGameCompleted(sf1GameDoc!);
    await GameService.handleMultiplayerRewards(sf1GameDoc!);
    const xpCountAfter = await XpTransaction.countDocuments({ sourceId: sf1GameId });
    const p1PartAfter = await TournamentParticipant.findOne({
      tournamentId: mainTourney._id,
      studentId: sf1P1.studentId,
    });
    recordTest(
      'Duplicate game completion events do not double-advance or duplicate XP/wins',
      xpCountBefore === xpCountAfter &&
        p1PartBefore?.wins === 1 &&
        p1PartAfter?.wins === 1
    );

    // Completed match cannot be replayed via startMatchGame
    const replayRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/matches/${sf1._id}/start`,
      'POST',
      sf1P1.token
    );
    recordTest('Completed tournament match cannot be replayed (400)', replayRes.status === 400);

    // Play SF2 & Final to crown Champion
    const sf2Start = await apiReq(
      `/api/tournaments/${mainTourney._id}/matches/${sf2._id}/start`,
      'POST',
      sf2P1.token
    );
    const sf2GameId = (sf2Start.data.game as { _id: string })._id;
    createdGameIds.push(sf2GameId);
    await GameService.resignGame(sf2GameId, sf2P2.userId); // sf2P1 wins

    const readyFinal = await TournamentMatch.findById(sf1.nextMatchId);
    recordTest(
      'Final match transitions from PENDING to READY once both Semifinals complete',
      readyFinal?.status === 'READY' &&
        readyFinal?.player1Id?.toString() === sf1P1.studentId &&
        readyFinal?.player2Id?.toString() === sf2P1.studentId
    );

    const finalStart = await apiReq(
      `/api/tournaments/${mainTourney._id}/matches/${readyFinal!._id}/start`,
      'POST',
      sf1P1.token
    );
    const finalGameId = (finalStart.data.game as { _id: string })._id;
    createdGameIds.push(finalGameId);
    await GameService.resignGame(finalGameId, sf2P1.userId); // sf1P1 becomes Champion!

    const completedTournament = await Tournament.findById(mainTourney._id);
    const champXpTx = await XpTransaction.findOne({
      studentId: sf1P1.studentId,
      sourceType: 'TOURNAMENT_CHAMPION',
      sourceId: mainTourney._id,
    });
    const champBadge = await StudentBadge.findOne({
      studentId: sf1P1.studentId,
      badgeCode: 'TOURNAMENT_PLAYER',
    });
    const finalStandingsRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/standings`,
      'GET',
      sf1P1.token
    );
    const standingsRows = finalStandingsRes.data.standings as Array<{
      rank: number;
      studentId: string;
      status: string;
      wins: number;
      losses: number;
    }>;

    recordTest(
      'Final completion marks tournament COMPLETED and sets winnerId to champion',
      completedTournament?.status === 'COMPLETED' &&
        completedTournament?.winnerId?.toString() === sf1P1.studentId
    );
    recordTest(
      'Tournament Champion bonus (+100 XP) & TOURNAMENT_PLAYER badge awarded via XpTransaction',
      champXpTx?.amount === 100 && Boolean(champBadge)
    );
    recordTest(
      'Final standings rank #1 is CHAMPION with accurate wins/losses',
      standingsRows[0]?.rank === 1 &&
        standingsRows[0]?.status === 'CHAMPION' &&
        standingsRows[0]?.studentId === sf1P1.studentId &&
        standingsRows[0]?.wins === 2 &&
        standingsRows[0]?.losses === 0
    );

    // Completed tournament cannot be cancelled
    const cancelDoneRes = await apiReq(
      `/api/tournaments/${mainTourney._id}/cancel`,
      'POST',
      adminToken
    );
    recordTest('Completed tournament cannot be cancelled (400)', cancelDoneRes.status === 400);

    // ====================================================
    // TEST SUITE 8.5: Single-Elimination Brackets for 2, 3, 4, 5, 6, 7, 8 Players & BYEs
    // ====================================================
    console.log('\n[Test Suite 8.5] Bracket Sizes (2..8 Players), BYE Handling & Completion:');

    for (const playerCount of [2, 3, 4, 5, 6, 7, 8]) {
      const t = await TournamentService.createTournament({
        userId: adminUser._id.toString(),
        name: `Bracket ${playerCount}P Cup`,
        maxParticipants: 8,
        timeControl: '10+0',
        status: 'REGISTRATION_OPEN',
      });
      const tid = t._id.toString();
      createdTournamentIds.push(tid);

      for (let i = 0; i < playerCount; i++) {
        await TournamentService.registerStudent(tid, students[i].userId);
      }

      const { tournament: startedT, matches } = await TournamentService.startTournament(tid);

      let bracketSize = 2;
      while (bracketSize < playerCount) bracketSize *= 2;
      const expectedRounds = Math.log2(bracketSize);
      const expectedByes = bracketSize - playerCount;
      const byeMatches = matches.filter((m) => m.status === 'BYE');
      const byeGamesCreated = byeMatches.some((m) => m.gameId !== null);

      // Play all READY matches round-by-round until tournament completes
      let safetySteps = 0;
      while (safetySteps < 15) {
        safetySteps++;
        const currentT = await Tournament.findById(tid);
        if (currentT?.status === 'COMPLETED') break;

        const readyMatches = await TournamentMatch.find({
          tournamentId: tid,
          status: 'READY',
        }).sort({ round: 1, matchNumber: 1 });

        if (readyMatches.length === 0) break;

        for (const rm of readyMatches) {
          const p1Stu = students.find((s) => s.studentId === rm.player1Id?.toString())!;
          const p2Stu = students.find((s) => s.studentId === rm.player2Id?.toString())!;
          const { game } = await TournamentService.startMatchGame(tid, rm._id.toString(), p1Stu.userId);
          createdGameIds.push(game._id.toString());
          // Player 1 wins by resignation of Player 2 (or Player 1 = seed 1 wins tournament)
          await GameService.resignGame(game._id.toString(), p2Stu.userId);
        }
      }

      const finishedT = await Tournament.findById(tid);
      recordTest(
        `${playerCount}-player bracket (${expectedRounds} rounds, ${expectedByes} BYEs, 0 BYE games) completes & crowns Champion`,
        startedT.totalRounds === expectedRounds &&
          matches.length === bracketSize - 1 &&
          byeMatches.length === expectedByes &&
          !byeGamesCreated &&
          finishedT?.status === 'COMPLETED' &&
          finishedT?.winnerId?.toString() === students[0].studentId
      );
    }

    console.log('\n======================================================');
    console.log(`Phase 8 Verification Complete: ${testsPassed} Passed, ${testsFailed} Failed.`);
    if (testsFailed === 0) {
      console.log(`✓ ALL ${testsPassed} PHASE 8 TESTS PASSED SUCCESSFULLY`);
    } else {
      console.error(`❌ SOME TESTS FAILED: ${testsFailed} failure(s)`);
    }
    console.log('======================================================\n');
  } catch (error) {
    console.error('Phase 8 Verification Error:', error);
    testsFailed++;
  } finally {
    for (const s of clientSockets) {
      if (s.connected) s.disconnect();
    }
    GameRoomManager.clearRooms();

    if (createdGameIds.length > 0) {
      await Game.deleteMany({ _id: { $in: createdGameIds } });
    }
    if (createdTournamentIds.length > 0) {
      await TournamentMatch.deleteMany({ tournamentId: { $in: createdTournamentIds } });
      await TournamentParticipant.deleteMany({ tournamentId: { $in: createdTournamentIds } });
      await Tournament.deleteMany({ _id: { $in: createdTournamentIds } });
    }
    if (createdStudentIds.length > 0) {
      await XpTransaction.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentBadge.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentProfile.deleteMany({ _id: { $in: createdStudentIds } });
    }
    if (createdUserIds.length > 0) {
      await TeacherProfile.deleteMany({ userId: { $in: createdUserIds } });
      await ParentProfile.deleteMany({ userId: { $in: createdUserIds } });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }

    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await disconnectDatabase();
  }

  if (testsFailed > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  runPhase8Verification();
}
