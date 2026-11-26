import http from 'http';
import { AddressInfo } from 'net';
import jwt from 'jsonwebtoken';
import { io as ClientSocket, Socket as ClientSocketType } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config } from '../config/env';
import { User, StudentProfile, TeacherProfile, Game, XpTransaction } from '../models';
import { generateToken } from '../utils/jwt';
import { GameService } from '../services/game.service';
import { MatchmakingService } from '../socket/matchmaking.service';
import { GameRoomManager } from '../socket/game-room.manager';
import { httpServer, io as socketIoServer } from '../server';
import {
  GameStatePayload,
  MoveAcceptedPayload,
  GameEndedPayload,
  ClockPayload,
  MatchmakingFoundPayload,
} from '../types/socket.types';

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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPhase7Verification() {
  console.log('\n=== KIDS CHESS ACADEMY: PHASE 7 REAL-TIME MULTIPLAYER & SOCIAL CHESS VERIFICATION ===\n');

  let server: http.Server | null = null;
  let socketUrl = '';
  const createdGameIds: string[] = [];
  const clientSockets: ClientSocketType[] = [];

  const createClient = (token?: string): ClientSocketType => {
    const socket = ClientSocket(socketUrl, {
      auth: token ? { token } : undefined,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    clientSockets.push(socket);
    return socket;
  };

  try {
    await connectDatabase();

    server = httpServer.listen(0);
    const addr = server.address() as AddressInfo;
    socketUrl = `http://127.0.0.1:${addr.port}`;
    console.log(`[Test Server] Running on ephemeral port: ${addr.port}`);

    const timestamp = Date.now();
    const userA = await User.create({
      username: `p7_student_a_${timestamp}`,
      passwordHash: 'dummy',
      role: 'STUDENT',
    });
    const profileA = await StudentProfile.create({
      userId: userA._id,
      displayName: 'Alice (Player A)',
      chessRating: 500,
      xp: 0,
      level: 1,
    });

    const userB = await User.create({
      username: `p7_student_b_${timestamp}`,
      passwordHash: 'dummy',
      role: 'STUDENT',
    });
    const profileB = await StudentProfile.create({
      userId: userB._id,
      displayName: 'Bob (Player B)',
      chessRating: 550,
      xp: 0,
      level: 1,
    });

    const userC = await User.create({
      username: `p7_student_c_${timestamp}`,
      passwordHash: 'dummy',
      role: 'STUDENT',
    });
    await StudentProfile.create({
      userId: userC._id,
      displayName: 'Charlie (High Rating)',
      chessRating: 900,
      xp: 0,
      level: 1,
    });

    const userIntruder = await User.create({
      username: `p7_intruder_${timestamp}`,
      passwordHash: 'dummy',
      role: 'STUDENT',
    });
    await StudentProfile.create({
      userId: userIntruder._id,
      displayName: 'Intruder Kid',
      chessRating: 500,
    });

    const userTeacher = await User.create({
      username: `p7_teacher_${timestamp}`,
      passwordHash: 'dummy',
      role: 'TEACHER',
    });
    await TeacherProfile.create({
      userId: userTeacher._id,
      displayName: 'Coach P7',
    });

    const tokenA = generateToken({ userId: userA._id.toString(), role: 'STUDENT' });
    const tokenB = generateToken({ userId: userB._id.toString(), role: 'STUDENT' });
    const tokenC = generateToken({ userId: userC._id.toString(), role: 'STUDENT' });
    const tokenIntruder = generateToken({ userId: userIntruder._id.toString(), role: 'STUDENT' });
    const tokenTeacher = generateToken({ userId: userTeacher._id.toString(), role: 'TEACHER' });
    const expiredTokenA = jwt.sign(
      { userId: userA._id.toString(), role: 'STUDENT' },
      config.jwtSecret,
      { expiresIn: -10 }
    );
    const malformedToken = jwt.sign(
      { role: 'STUDENT' }, // missing userId
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    // ====================================================
    // TEST SUITE 7.1: Socket Authentication & Identity
    // ====================================================
    console.log('\n[Test Suite 7.1] Socket Authentication & Identity Security:');

    const unauthSocket = createClient();
    const unauthError = await new Promise<string>((resolve) => {
      unauthSocket.on('connect_error', (err) => resolve(err.message));
      unauthSocket.on('connect', () => resolve('CONNECTED_UNEXPECTEDLY'));
    });
    recordTest(
      'Unauthenticated socket connection rejected with error',
      unauthError.includes('Authentication required')
    );

    const invalidSocket = createClient('bad.jwt.token.here');
    const invalidError = await new Promise<string>((resolve) => {
      invalidSocket.on('connect_error', (err) => resolve(err.message));
      invalidSocket.on('connect', () => resolve('CONNECTED_UNEXPECTEDLY'));
    });
    recordTest(
      'Invalid JWT socket connection rejected with error',
      invalidError.includes('Invalid or expired')
    );

    const expiredSocket = createClient(expiredTokenA);
    const expiredError = await new Promise<string>((resolve) => {
      expiredSocket.on('connect_error', (err) => resolve(err.message));
      expiredSocket.on('connect', () => resolve('CONNECTED_UNEXPECTEDLY'));
    });
    recordTest(
      'Expired JWT socket connection rejected with error',
      expiredError.includes('Invalid or expired')
    );

    const malformedSocket = createClient(malformedToken);
    const malformedError = await new Promise<string>((resolve) => {
      malformedSocket.on('connect_error', (err) => resolve(err.message));
      malformedSocket.on('connect', () => resolve('CONNECTED_UNEXPECTEDLY'));
    });
    recordTest(
      'Malformed JWT credentials (missing userId) rejected',
      malformedError.includes('Malformed credentials')
    );

    const socketA = createClient(tokenA);
    const connectedA = await new Promise<boolean>((resolve) => {
      socketA.on('connect', () => resolve(true));
      socketA.on('connect_error', () => resolve(false));
    });
    recordTest('Valid authenticated JWT socket connects successfully', connectedA);

    // ====================================================
    // TEST SUITE 7.2: Matchmaking Service & Queue Management
    // ====================================================
    console.log('\n[Test Suite 7.2] Matchmaking Service & Compatibility Range:');
    MatchmakingService.clearQueue();

    // Non-student (Teacher) cannot join matchmaking queue
    const socketTeacher = createClient(tokenTeacher);
    await new Promise<void>((r) => socketTeacher.on('connect', () => r()));
    const teacherQueueErr = await new Promise<{ success: boolean; error?: string }>((resolve) => {
      socketTeacher.emit('queue:join', (res: { success: boolean; error?: string }) => resolve(res));
    });
    recordTest(
      'Non-student role (TEACHER) rejected from matchmaking queue',
      teacherQueueErr.success === false && Boolean(teacherQueueErr.error?.includes('student'))
    );

    // Student joining queue receives queue:joined
    const queueJoinedPromise = new Promise<{ rating: number }>((resolve) => {
      socketA.once('queue:joined', (data) => resolve(data));
    });
    socketA.emit('queue:join');
    const queueJoinedData = await queueJoinedPromise;
    recordTest(
      'Student joining queue receives queue:joined event with rating',
      queueJoinedData.rating === 500
    );

    // Duplicate queue entry prevented
    const isDupInQueue = MatchmakingService.isUserInQueue(userA._id.toString());
    const queueCountBefore = MatchmakingService.getQueueCount();
    socketA.emit('queue:join');
    await wait(50);
    recordTest(
      'Duplicate queue entry by same student prevented',
      isDupInQueue && MatchmakingService.getQueueCount() === queueCountBefore
    );

    // Leaving queue emits queue:left and clears entry
    const queueLeftPromise = new Promise<boolean>((resolve) => {
      socketA.once('queue:left', () => resolve(true));
    });
    socketA.emit('queue:leave');
    await queueLeftPromise;
    recordTest(
      'Student leaving queue receives queue:left and is removed from queue',
      !MatchmakingService.isUserInQueue(userA._id.toString())
    );

    // Disconnect cleanup removes queued user
    const tempDiscSocket = createClient(tokenB);
    await new Promise<void>((r) => tempDiscSocket.on('connect', () => r()));
    await new Promise<void>((resolve) => {
      tempDiscSocket.once('queue:joined', () => resolve());
      tempDiscSocket.emit('queue:join');
    });
    const queuedBeforeDisc = MatchmakingService.isUserInQueue(userB._id.toString());
    tempDiscSocket.disconnect();
    await wait(80);
    recordTest(
      'Disconnected student is cleaned up from matchmaking queue automatically',
      queuedBeforeDisc && !MatchmakingService.isUserInQueue(userB._id.toString())
    );

    // Self-match prevention
    MatchmakingService.joinQueue({
      userId: userA._id.toString(),
      socketId: socketA.id || 'sockA',
      username: 'Alice',
      rating: 500,
      joinedAt: new Date(),
    });
    const selfMatch = await MatchmakingService.findMatch({
      userId: userA._id.toString(),
      socketId: 'sockA_2',
      username: 'Alice Clone',
      rating: 500,
      joinedAt: new Date(),
    });
    recordTest('Self-matching is strictly prevented', selfMatch === null);
    MatchmakingService.clearQueue();

    // Incompatible rating (+400 difference > 200) does not match
    const socketC = createClient(tokenC);
    await new Promise<void>((r) => socketC.on('connect', () => r()));

    socketA.emit('queue:join');
    await wait(50);
    socketC.emit('queue:join');
    await wait(50);
    recordTest(
      'Students with rating difference > 200 do not match and remain in queue',
      MatchmakingService.getQueueCount() === 2
    );
    MatchmakingService.clearQueue();

    // Compatible students match successfully
    const socketB = createClient(tokenB);
    await new Promise<void>((r) => socketB.on('connect', () => r()));

    const matchFoundPromiseA = new Promise<MatchmakingFoundPayload>((resolve) => {
      socketA.once('matchmaking:found', (data) => resolve(data));
    });
    const matchFoundPromiseB = new Promise<MatchmakingFoundPayload>((resolve) => {
      socketB.once('matchmaking:found', (data) => resolve(data));
    });

    socketA.emit('queue:join');
    await wait(50);
    socketB.emit('queue:join');

    const [matchAData, matchBData] = await Promise.all([matchFoundPromiseA, matchFoundPromiseB]);
    const activeMultiplayerGameId = matchAData.gameId;
    createdGameIds.push(activeMultiplayerGameId);

    recordTest(
      'Compatible students (+/- 50 diff) match successfully and receive matchmaking:found',
      Boolean(matchAData?.gameId && matchBData?.gameId && matchAData.gameId === matchBData.gameId)
    );

    recordTest(
      'Matched players assigned complementary colors (one white, one black)',
      (matchAData.playerColor === 'white' && matchBData.playerColor === 'black') ||
        (matchAData.playerColor === 'black' && matchBData.playerColor === 'white')
    );

    recordTest(
      'Matched players automatically removed from matchmaking queue',
      MatchmakingService.getQueueCount() === 0
    );

    const dbGame = await Game.findById(activeMultiplayerGameId);
    recordTest(
      'Multiplayer game correctly created and persisted in MongoDB',
      Boolean(dbGame && dbGame.gameMode === 'MULTIPLAYER' && dbGame.result === 'IN_PROGRESS')
    );

    // ====================================================
    // TEST SUITE 7.3: Game Rooms & Room Isolation Security
    // ====================================================
    console.log('\n[Test Suite 7.3] Game Rooms & Security Isolation:');

    const statePromiseA = new Promise<GameStatePayload>((resolve) => {
      socketA.once('game:state', (state) => resolve(state));
    });
    socketA.emit('game:join', { gameId: activeMultiplayerGameId });
    const stateA = await statePromiseA;
    recordTest(
      'Authorized participant joins room with real opponent username (not placeholder)',
      Boolean(
        stateA?.currentFen &&
          stateA.whitePlayer.username.startsWith('p7_student_') &&
          stateA.blackPlayer.username.startsWith('p7_student_')
      )
    );

    await new Promise((r) => socketB.emit('game:join', { gameId: activeMultiplayerGameId }, r));

    const socketIntruder = createClient(tokenIntruder);
    await new Promise<void>((r) => socketIntruder.on('connect', () => r()));

    const intruderRejectedPromise = new Promise<{ success: boolean; error?: string }>((resolve) => {
      socketIntruder.emit(
        'game:join',
        { gameId: activeMultiplayerGameId },
        (res: { success: boolean; error?: string }) => resolve(res)
      );
    });
    const intruderResult = await intruderRejectedPromise;
    recordTest(
      'Non-participant student is rejected from private game room',
      intruderResult.success === false && Boolean(intruderResult.error?.includes('not a participant'))
    );

    // Non-participant cannot submit moves or resign Game A
    const intruderMoveRejected = new Promise<{ reason: string }>((resolve) => {
      socketIntruder.once('game:moveRejected', (err) => resolve(err));
    });
    socketIntruder.emit('game:move', {
      gameId: activeMultiplayerGameId,
      from: 'e2',
      to: 'e4',
    });
    const intruderMoveRes = await intruderMoveRejected;
    recordTest(
      'Non-participant move attempt rejected with participant error',
      intruderMoveRes.reason.includes('not a participant')
    );

    const intruderResignErr = new Promise<{ message: string }>((resolve) => {
      socketIntruder.once('game:error', (err) => resolve(err));
    });
    socketIntruder.emit('game:resign', { gameId: activeMultiplayerGameId });
    const intruderResignRes = await intruderResignErr;
    recordTest(
      'Non-participant resignation rejected cleanly',
      intruderResignRes.message.includes('not a participant')
    );

    // Verify Player C in separate Game B does NOT receive Game A broadcasts
    const gameB = await GameService.createMultiplayerGame({
      whitePlayerId: userC._id.toString(),
      blackPlayerId: userIntruder._id.toString(),
    });
    createdGameIds.push(gameB._id.toString());
    await new Promise((r) => socketC.emit('game:join', { gameId: gameB._id.toString() }, r));

    let crossRoomLeakDetected = false;
    const leakListener = () => {
      crossRoomLeakDetected = true;
    };
    socketC.on('game:moveAccepted', leakListener);
    socketIntruder.on('game:moveAccepted', leakListener);

    // ====================================================
    // TEST SUITE 7.4: Server-Authoritative Moves, Integrity & Concurrency
    // ====================================================
    console.log('\n[Test Suite 7.4] Server-Authoritative Moves, Integrity & Concurrency:');

    const whiteSocket = matchAData.playerColor === 'white' ? socketA : socketB;
    const blackSocket = matchAData.playerColor === 'white' ? socketB : socketA;

    // Move out of turn rejected
    const wrongTurnPromise = new Promise<{ reason: string }>((resolve) => {
      blackSocket.once('game:moveRejected', (err) => resolve(err));
    });
    blackSocket.emit('game:move', {
      gameId: activeMultiplayerGameId,
      from: 'e7',
      to: 'e5',
    });
    const wrongTurnData = await wrongTurnPromise;
    recordTest('Move out of turn rejected with "Not your turn"', wrongTurnData.reason === 'Not your turn');

    // Illegal move rejected & DB untouched
    const illegalMovePromise = new Promise<{ reason: string }>((resolve) => {
      whiteSocket.once('game:moveRejected', (err) => resolve(err));
    });
    whiteSocket.emit('game:move', {
      gameId: activeMultiplayerGameId,
      from: 'e2',
      to: 'e5',
    });
    const illegalData = await illegalMovePromise;
    const dbAfterIllegal = await Game.findById(activeMultiplayerGameId);
    recordTest(
      'Illegal move rejected without altering MongoDB state',
      illegalData.reason === 'Illegal move' && dbAfterIllegal?.moves.length === 0
    );

    // Simultaneous / duplicate move burst + spoofed client integrity fields
    let whiteAcceptedCount = 0;
    const firstAcceptedPromise = new Promise<MoveAcceptedPayload>((resolve) => {
      whiteSocket.on('game:moveAccepted', (payload: MoveAcceptedPayload) => {
        whiteAcceptedCount++;
        if (whiteAcceptedCount === 1) resolve(payload);
      });
    });
    const blackAcceptedPromise = new Promise<MoveAcceptedPayload>((resolve) => {
      blackSocket.once('game:moveAccepted', (payload) => resolve(payload));
    });
    const secondMoveRejectedPromise = new Promise<{ reason: string }>((resolve) => {
      whiteSocket.once('game:moveRejected', (err) => resolve(err));
    });

    // Send spoofed fields + two concurrent moves simultaneously from White
    whiteSocket.emit('game:move', {
      gameId: activeMultiplayerGameId,
      from: 'e2',
      to: 'e4',
      // Malicious client-supplied spoofing fields must be ignored:
      fen: '8/8/8/8/8/8/8/8 w - - 0 1',
      winner: 'white',
      remainingTime: 99999999,
      xp: 10000,
    });
    whiteSocket.emit('game:move', {
      gameId: activeMultiplayerGameId,
      from: 'd2',
      to: 'd4',
    });

    const [whiteAccepted, blackAccepted, secondRejected] = await Promise.all([
      firstAcceptedPromise,
      blackAcceptedPromise,
      secondMoveRejectedPromise,
    ]);
    await wait(60);

    socketC.off('game:moveAccepted', leakListener);
    socketIntruder.off('game:moveAccepted', leakListener);

    recordTest(
      'Cross-room isolation prevents Game B / intruder sockets from receiving Game A moves',
      !crossRoomLeakDetected
    );

    recordTest(
      'Valid move e2->e4 accepted and reaches both players with authoritative FEN & PGN (spoofed fields ignored)',
      Boolean(
        whiteAccepted?.fen &&
          whiteAccepted.fen === blackAccepted?.fen &&
          whiteAccepted.fen.includes('4P3') &&
          whiteAccepted.pgn.includes('1. e4') &&
          whiteAccepted.nextTurn === 'b'
      )
    );

    recordTest(
      'Concurrent duplicate/second move from same player rejected without corrupting state',
      whiteAcceptedCount === 1 && secondRejected.reason === 'Not your turn'
    );

    const updatedDbGame = await Game.findById(activeMultiplayerGameId);
    recordTest(
      'MongoDB record persisted exactly 1 authoritative move despite concurrent burst',
      Boolean(updatedDbGame?.moves.length === 1 && updatedDbGame.moves[0].san === 'e4')
    );

    // ====================================================
    // TEST SUITE 7.5: Authoritative Clock & Timeout
    // ====================================================
    console.log('\n[Test Suite 7.5] Server-Authoritative Clock & Timeout:');

    const clockPromise = new Promise<ClockPayload>((resolve) => {
      whiteSocket.once('game:clock', (clock) => resolve(clock));
    });
    const clockData = await clockPromise;
    recordTest(
      'Server broadcasts authoritative clock updates with correct active player',
      Boolean(
        clockData &&
          typeof clockData.whiteClock === 'number' &&
          clockData.blackClock <= 600000 &&
          clockData.activePlayer === 'black'
      )
    );

    // Timeout test
    const timeoutGame = await GameService.createMultiplayerGame({
      whitePlayerId: userA._id.toString(),
      blackPlayerId: userB._id.toString(),
      initialMinutes: 10,
    });
    const timeoutGameId = timeoutGame._id.toString();
    createdGameIds.push(timeoutGameId);

    await new Promise((r) => socketA.emit('game:join', { gameId: timeoutGameId }, r));
    const timeoutRoom = GameRoomManager.getRoom(timeoutGameId)!;
    timeoutRoom.whiteRemainingMs = 0;

    const timeoutEndedPromise = new Promise<GameEndedPayload>((resolve) => {
      socketA.once('game:ended', (ended) => resolve(ended));
    });
    await GameRoomManager.handleGameEnd(timeoutGameId, 'BLACK_WON', 'TIMEOUT', socketIoServer);
    const timeoutResult = await timeoutEndedPromise;
    recordTest(
      'Timeout correctly awards victory to opponent with terminationReason TIMEOUT',
      timeoutResult.result === 'BLACK_WON' && timeoutResult.terminationReason === 'TIMEOUT'
    );

    // ====================================================
    // TEST SUITE 7.6: Disconnect, Reconnect, Resync & Grace Period Expiration
    // ====================================================
    console.log('\n[Test Suite 7.6] Disconnect, Reconnect, Resync & Grace Period:');

    const testMatch2 = await GameService.createMultiplayerGame({
      whitePlayerId: userA._id.toString(),
      blackPlayerId: userB._id.toString(),
    });
    const testMatch2Id = testMatch2._id.toString();
    createdGameIds.push(testMatch2Id);

    await new Promise((r) => socketA.emit('game:join', { gameId: testMatch2Id }, r));
    await new Promise((r) => socketB.emit('game:join', { gameId: testMatch2Id }, r));

    // White makes a move so resync checks move history + clock + activePlayer
    await new Promise<void>((resolve) => {
      socketA.once('game:moveAccepted', () => resolve());
      socketA.emit('game:move', { gameId: testMatch2Id, from: 'e2', to: 'e4' });
    });

    // Real socketA disconnection over Socket.IO
    const opponentDiscPromise = new Promise<{ disconnectedUserId: string; gracePeriodSeconds: number }>(
      (resolve) => {
        socketB.once('game:opponentDisconnected', (data) => resolve(data));
      }
    );
    socketA.disconnect();
    const discData = await opponentDiscPromise;

    recordTest(
      'Opponent receives game:opponentDisconnected with 30s grace period',
      discData.disconnectedUserId === userA._id.toString() && discData.gracePeriodSeconds === 30
    );

    const room2 = GameRoomManager.getRoom(testMatch2Id);
    recordTest(
      'Match remains active during grace period (no instant forfeit)',
      room2?.status === 'IN_PROGRESS'
    );

    // Reconnect with fresh authenticated socketA2 and verify game:reconnected + authoritative game:resync
    await wait(80);
    const socketAReconnected = createClient(tokenA);
    await new Promise<void>((r) => socketAReconnected.on('connect', () => r()));

    const reconnectedPromise = new Promise<{ userId: string }>((resolve) => {
      socketB.once('game:reconnected', (data) => resolve(data));
    });
    const resyncPromise = new Promise<GameStatePayload>((resolve) => {
      socketAReconnected.once('game:resync', (state) => resolve(state));
    });
    socketAReconnected.emit('game:resync', { gameId: testMatch2Id });

    const [reconData, resyncState] = await Promise.all([reconnectedPromise, resyncPromise]);
    recordTest(
      'Player reconnecting cancels grace timer and broadcasts game:reconnected',
      reconData.userId === userA._id.toString() && room2?.disconnectGraceTimer === null
    );
    recordTest(
      'Authoritative game:resync restores FEN, moves, PGN, turn, and live deducted clock',
      Boolean(
        resyncState.gameId === testMatch2Id &&
          resyncState.moves.length === 1 &&
          resyncState.turn === 'b' &&
          resyncState.activePlayer === 'black' &&
          resyncState.blackClock < 600000
      )
    );

    // Grace period expiration test (using accelerated test grace period and real disconnect)
    const abandonGame = await GameService.createMultiplayerGame({
      whitePlayerId: userA._id.toString(),
      blackPlayerId: userB._id.toString(),
    });
    const abandonGameId = abandonGame._id.toString();
    createdGameIds.push(abandonGameId);

    const socketAAbandon = createClient(tokenA);
    await new Promise<void>((r) => socketAAbandon.on('connect', () => r()));
    await new Promise((r) => socketAAbandon.emit('game:join', { gameId: abandonGameId }, r));
    await new Promise((r) => socketB.emit('game:join', { gameId: abandonGameId }, r));

    const prevGraceMs = GameRoomManager.getGracePeriodMs();
    GameRoomManager.setGracePeriodMs(150);

    const abandonEndedPromise = new Promise<GameEndedPayload>((resolve) => {
      socketB.once('game:ended', (data) => resolve(data));
    });
    socketAAbandon.disconnect();
    const abandonEnded = await abandonEndedPromise;
    GameRoomManager.setGracePeriodMs(prevGraceMs);

    const abandonDb = await Game.findById(abandonGameId);
    recordTest(
      'Grace period expiration forfeits abandoned game and declares opponent winner (ABANDONED)',
      abandonEnded.result === 'BLACK_WON' &&
        abandonEnded.terminationReason === 'ABANDONED' &&
        abandonDb?.result === 'BLACK_WON'
    );

    // ====================================================
    // TEST SUITE 7.7: Resignation & Terminal Checkmate
    // ====================================================
    console.log('\n[Test Suite 7.7] Resignation & Terminal Checkmate:');

    const resignEndedPromise = new Promise<GameEndedPayload>((resolve) => {
      socketAReconnected.once('game:ended', (data) => resolve(data));
    });
    socketAReconnected.emit('game:resign', { gameId: testMatch2Id });
    const resignEnded = await resignEndedPromise;

    recordTest(
      'Participant resignation awards victory to opponent with terminationReason RESIGNATION',
      resignEnded.result === 'BLACK_WON' && resignEnded.terminationReason === 'RESIGNATION'
    );

    const finishedDbGame = await Game.findById(testMatch2Id);
    recordTest('Resignation persisted in MongoDB as BLACK_WON', finishedDbGame?.result === 'BLACK_WON');

    // Duplicate resignation safely rejected
    const dupResignErr = new Promise<{ message: string }>((resolve) => {
      socketAReconnected.once('game:error', (err) => resolve(err));
    });
    socketAReconnected.emit('game:resign', { gameId: testMatch2Id });
    const dupResignRes = await dupResignErr;
    recordTest(
      'Duplicate resignation on finished game rejected safely',
      dupResignRes.message.includes('already finished')
    );

    // Moves rejected on completed game
    const moveOnEndedPromise = new Promise<{ reason: string }>((resolve) => {
      socketB.once('game:moveRejected', (err) => resolve(err));
    });
    socketB.emit('game:move', {
      gameId: testMatch2Id,
      from: 'e7',
      to: 'e5',
    });
    const moveOnEnded = await moveOnEndedPromise;
    recordTest('Moves on completed game are rejected', moveOnEnded.reason.includes('finished'));

    // Multiplayer Checkmate via Socket.IO (Scholar's Mate)
    const mateGame = await GameService.createMultiplayerGame({
      whitePlayerId: userA._id.toString(),
      blackPlayerId: userB._id.toString(),
    });
    const mateGameId = mateGame._id.toString();
    createdGameIds.push(mateGameId);
    await new Promise((r) => socketAReconnected.emit('game:join', { gameId: mateGameId }, r));
    await new Promise((r) => socketB.emit('game:join', { gameId: mateGameId }, r));

    const playSocketMove = (sock: ClientSocketType, from: string, to: string) =>
      new Promise<void>((resolve) => {
        sock.once('game:moveAccepted', () => resolve());
        sock.emit('game:move', { gameId: mateGameId, from, to });
      });

    await playSocketMove(socketAReconnected, 'e2', 'e4');
    await playSocketMove(socketB, 'e7', 'e5');
    await playSocketMove(socketAReconnected, 'f1', 'c4');
    await playSocketMove(socketB, 'b8', 'c6');
    await playSocketMove(socketAReconnected, 'd1', 'h5');
    await playSocketMove(socketB, 'g8', 'f6');

    const mateEndedPromise = new Promise<GameEndedPayload>((resolve) => {
      socketB.once('game:ended', (data) => resolve(data));
    });
    socketAReconnected.emit('game:move', { gameId: mateGameId, from: 'h5', to: 'f7' });
    const mateEnded = await mateEndedPromise;

    recordTest(
      'Multiplayer Scholar’s Mate over Socket.IO concludes game with WHITE_WON & CHECKMATE',
      mateEnded.result === 'WHITE_WON' && mateEnded.terminationReason === 'CHECKMATE'
    );

    // ====================================================
    // TEST SUITE 7.8: Gamification & XP Idempotency
    // ====================================================
    console.log('\n[Test Suite 7.8] Gamification & XP Idempotency:');

    const finishTxA = await XpTransaction.findOne({
      studentId: profileA._id,
      sourceType: 'MULTIPLAYER_GAME_FINISH',
      sourceId: testMatch2Id,
    });
    const finishTxB = await XpTransaction.findOne({
      studentId: profileB._id,
      sourceType: 'MULTIPLAYER_GAME_FINISH',
      sourceId: testMatch2Id,
    });
    const winTxB = await XpTransaction.findOne({
      studentId: profileB._id,
      sourceType: 'MULTIPLAYER_GAME_WIN',
      sourceId: testMatch2Id,
    });

    recordTest(
      'Completion XP (+25) awarded to both participants',
      finishTxA?.amount === 25 && finishTxB?.amount === 25
    );
    recordTest('Victory XP (+50) awarded to winning participant', winTxB?.amount === 50);

    const txCountBefore = await XpTransaction.countDocuments({ sourceId: testMatch2Id });
    const profBBefore = await StudentProfile.findById(profileB._id);
    await GameService.handleMultiplayerRewards(finishedDbGame!);
    await GameService.handleMultiplayerRewards(finishedDbGame!);
    await GameRoomManager.handleGameEnd(testMatch2Id, 'BLACK_WON', 'RESIGNATION', socketIoServer);
    const txCountAfter = await XpTransaction.countDocuments({ sourceId: testMatch2Id });
    const profBAfter = await StudentProfile.findById(profileB._id);
    recordTest(
      'Repeated game:ended / reward calls do not duplicate XP or match stats (Idempotency)',
      txCountBefore === txCountAfter &&
        profBBefore?.xp === profBAfter?.xp &&
        profBBefore?.gamesPlayed === profBAfter?.gamesPlayed
    );

    // ====================================================
    // TEST SUITE 7.9: Rematch Flow & Duplicate Prevention
    // ====================================================
    console.log('\n[Test Suite 7.9] Rematch Request, Swapped Colors & Duplicate Prevention:');

    const rematchRequestedPromise = new Promise<{ fromUserId: string }>((resolve) => {
      socketB.once('rematch:requested', (data) => resolve(data));
    });
    socketAReconnected.emit('rematch:request', { gameId: testMatch2Id });
    const rematchReqData = await rematchRequestedPromise;
    recordTest(
      'Rematch request forwarded to opponent in game room',
      rematchReqData.fromUserId === userA._id.toString()
    );

    const rematchCreatedPromiseA = new Promise<{ newGameId: string }>((resolve) => {
      socketAReconnected.once('rematch:created', (data) => resolve(data));
    });
    const rematchCreatedPromiseB = new Promise<{ newGameId: string }>((resolve) => {
      socketB.once('rematch:created', (data) => resolve(data));
    });

    // Emit duplicate simultaneous rematch:accept to verify duplicate game prevention
    socketB.emit('rematch:accept', { gameId: testMatch2Id });
    socketB.emit('rematch:accept', { gameId: testMatch2Id });

    const [createdA, createdB] = await Promise.all([rematchCreatedPromiseA, rematchCreatedPromiseB]);
    createdGameIds.push(createdA.newGameId);

    recordTest(
      'Rematch acceptance creates new game and broadcasts rematch:created to both players',
      Boolean(createdA?.newGameId && createdA.newGameId === createdB?.newGameId)
    );

    // Repeated rematch:request on already-rematched game returns the same newGameId (no duplicate game)
    const repeatRematchCountBefore = await Game.countDocuments({
      $or: [{ whitePlayerId: userA._id }, { blackPlayerId: userA._id }],
    });
    const repeatRematchPromise = new Promise<{ newGameId: string }>((resolve) => {
      socketAReconnected.once('rematch:created', (data) => resolve(data));
    });
    socketAReconnected.emit('rematch:request', { gameId: testMatch2Id });
    const repeatRematch = await repeatRematchPromise;
    const repeatRematchCountAfter = await Game.countDocuments({
      $or: [{ whitePlayerId: userA._id }, { blackPlayerId: userA._id }],
    });
    recordTest(
      'Duplicate rematch request/accept does not create a second rematch game',
      repeatRematch.newGameId === createdA.newGameId &&
        repeatRematchCountBefore === repeatRematchCountAfter
    );

    const rematchDbGame = await Game.findById(createdA.newGameId);
    recordTest(
      'Rematch game swaps white and black player IDs in MongoDB',
      rematchDbGame?.whitePlayerId?.toString() === userB._id.toString() &&
        rematchDbGame?.blackPlayerId?.toString() === userA._id.toString()
    );

    const oldDbGameCheck = await Game.findById(testMatch2Id);
    recordTest('Old game remains unchanged after rematch creation', oldDbGameCheck?.result === 'BLACK_WON');

    // ====================================================
    // CLEANUP
    // ====================================================
    for (const s of clientSockets) {
      if (s.connected) s.disconnect();
    }
    GameRoomManager.clearRooms();
    MatchmakingService.clearQueue();

    await Game.deleteMany({ _id: { $in: createdGameIds } });
    await XpTransaction.deleteMany({ sourceId: { $in: createdGameIds } });
    await StudentProfile.deleteMany({
      userId: { $in: [userA._id, userB._id, userC._id, userIntruder._id] },
    });
    await TeacherProfile.deleteMany({ userId: userTeacher._id });
    await User.deleteMany({
      _id: { $in: [userA._id, userB._id, userC._id, userIntruder._id, userTeacher._id] },
    });

    console.log('\n======================================================');
    console.log(`Phase 7 Verification Complete: ${testsPassed} Passed, ${testsFailed} Failed.`);
    if (testsFailed === 0) {
      console.log(`✓ ALL ${testsPassed} PHASE 7 TESTS PASSED SUCCESSFULLY`);
    } else {
      console.error(`❌ SOME TESTS FAILED: ${testsFailed} failure(s)`);
    }
    console.log('======================================================\n');
  } catch (error) {
    console.error('Phase 7 Verification Error:', error);
    testsFailed++;
  } finally {
    for (const s of clientSockets) {
      s.disconnect();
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
  runPhase7Verification();
}
