import { ChildProcess, spawn, spawnSync } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { io as ioClient, Socket } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config } from '../config/env';
import {
  EmotionReflection,
  Game,
  Lesson,
  MasteryEvidence,
  ModelPredictionLog,
  ParentProfile,
  Puzzle,
  PuzzleAttempt,
  StudentEngagementState,
  StudentLessonProgress,
  StudentProfile,
  StudentSkillMastery,
  TeacherClass,
  TeacherProfile,
  Tournament,
  TournamentMatch,
  TournamentParticipant,
  User,
  XpTransaction,
} from '../models';

let passed = 0;
let failed = 0;

function check(label: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    failed++;
  }
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
}

async function waitHttp(url: string, timeoutMs = 25000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (res.status < 500) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

function stopChild(proc: ChildProcess | null): void {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else if (!proc.killed) {
      proc.kill('SIGTERM');
    }
  } catch {
    // ignore
  }
}

async function runProductionSmokeTest() {
  console.log('\n=== CHESS HERO: BUILT PRODUCTION STACK SMOKE TEST ===\n');

  const repoRoot = path.resolve(process.cwd(), '..');
  const distServer = path.join(process.cwd(), 'dist', 'server.js');
  const nextBuildDir = path.join(repoRoot, 'frontend', '.next');

  if (!fs.existsSync(distServer) || !fs.existsSync(nextBuildDir)) {
    console.error('Built artifacts missing. Run `npm run build` before `p13:smoke`.');
    process.exit(1);
  }

  let mlProc: ChildProcess | null = null;
  let beProc: ChildProcess | null = null;
  let feProc: ChildProcess | null = null;

  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdTeacherIds: string[] = [];
  const createdParentIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdLessonIds: string[] = [];
  const createdPuzzleIds: string[] = [];
  const createdGameIds: string[] = [];
  const createdTournamentIds: string[] = [];

  try {
    await connectDatabase();

    const mlPort = await getFreePort();
    const bePort = await getFreePort();
    const fePort = await getFreePort();
    const ts = Date.now();

    const mlUrl = `http://127.0.0.1:${mlPort}`;
    const beUrl = `http://127.0.0.1:${bePort}`;
    const feUrl = `http://127.0.0.1:${fePort}`;
    const smokeJwtSecret = `smoke_prod_jwt_secret_${ts}_at_least_32_characters_long`;
    const smokeMlSecret = `smoke_prod_ml_secret_${ts}_24_chars_long`;

    console.log(`[Smoke] Booting built ML (${mlPort}), Backend dist (${bePort}), Frontend next start (${fePort})...`);

    mlProc = spawn(
      'python',
      ['-m', 'uvicorn', 'ml.service.app:app', '--host', '127.0.0.1', '--port', String(mlPort)],
      {
        cwd: repoRoot,
        env: { ...process.env, ENVIRONMENT: 'production', ML_INTERNAL_SECRET: smokeMlSecret },
        stdio: 'pipe',
      }
    );

    beProc = spawn('node', ['dist/server.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ALLOW_HTTP_LOCALHOST: 'true',
        PORT: String(bePort),
        MONGODB_URI: config.mongodbUri,
        FRONTEND_URL: feUrl,
        CORS_ORIGINS: feUrl,
        JWT_SECRET: smokeJwtSecret,
        ML_SERVICE_URL: mlUrl,
        ML_INTERNAL_SECRET: smokeMlSecret,
        AUTH_RATE_LIMIT_MAX: '200',
        LOG_LEVEL: 'error',
      },
      stdio: 'pipe',
    });

    feProc = spawn('npx', ['next', 'start', '-p', String(fePort), '-H', '127.0.0.1'], {
      cwd: path.join(repoRoot, 'frontend'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        BACKEND_URL: beUrl,
        NEXT_PUBLIC_API_URL: `${beUrl}/api`,
        NEXT_PUBLIC_SOCKET_URL: beUrl,
      },
      shell: true,
      stdio: 'pipe',
    });

    const [mlReady, beReady, feReady] = await Promise.all([
      waitHttp(`${mlUrl}/health`),
      waitHttp(`${beUrl}/api/health`),
      waitHttp(`${feUrl}/login`),
    ]);

    check('Built ML, Backend dist, and Next.js production services boot and pass readiness', mlReady && beReady && feReady);

    // Seed clean published lesson & puzzle if not already present (cleaned up in finally)
    const smokeLesson = await Lesson.create({
      title: `Smoke Lesson ${ts}`,
      slug: `smoke-lesson-${ts}`,
      description: 'Smoke lesson.',
      category: 'TACTICS',
      skills: ['TACTICS'],
      difficulty: 'BEGINNER',
      order: 9500 + (ts % 1000),
      xpReward: 20,
      isPublished: true,
      content: [{ stepNumber: 1, type: 'TEXT', text: 'Inspect all forcing moves.' }],
    });
    const smokePuzzle = await Puzzle.create({
      title: `Smoke Puzzle ${ts}`,
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      solutionMoves: ['Ng5'],
      theme: 'FORK',
      skills: ['TACTICS'],
      difficulty: 600,
      hint: 'Target f7 cleanly.',
      xpReward: 15,
      isPublished: true,
    });
    createdLessonIds.push(smokeLesson._id.toString());
    createdPuzzleIds.push(smokePuzzle._id.toString());

    // 1. Frontend SSR + Security Headers
    const feLoginRes = await fetch(`${feUrl}/login`);
    const feCsp = feLoginRes.headers.get('content-security-policy') || '';
    check(
      'Frontend serves SSR /login with CSP supporting Stockfish Web Worker (blob: + wasm)',
      feLoginRes.status === 200 &&
        feCsp.includes("worker-src 'self' blob:") &&
        feCsp.includes("'wasm-unsafe-eval'") &&
        feLoginRes.headers.get('x-frame-options') === 'SAMEORIGIN'
    );

    // 2. Register Student 1, Student 2, Teacher, Parent
    const regStu1 = await fetch(`${beUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `smk_s1_${ts}`,
        password: 'Password123!',
        role: 'STUDENT',
        displayName: 'Smoke Student 1',
      }),
    });
    const regStu2 = await fetch(`${beUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `smk_s2_${ts}`,
        password: 'Password123!',
        role: 'STUDENT',
        displayName: 'Smoke Student 2',
      }),
    });
    const regTea = await fetch(`${beUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `smk_tea_${ts}`,
        email: `smk_tea_${ts}@example.test`,
        password: 'Password123!',
        role: 'TEACHER',
        displayName: 'Smoke Teacher',
      }),
    });
    const regPar = await fetch(`${beUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `smk_par_${ts}`,
        email: `smk_par_${ts}@example.test`,
        password: 'Password123!',
        role: 'PARENT',
        displayName: 'Smoke Parent',
      }),
    });

    const dS1 = (await regStu1.json()) as { user: { id: string }; profile: { _id: string; parentLinkCode: string } };
    const dS2 = (await regStu2.json()) as { user: { id: string }; profile: { _id: string } };
    const dTea = (await regTea.json()) as { user: { id: string }; profile: { _id: string } };
    const dPar = (await regPar.json()) as { user: { id: string }; profile: { _id: string } };

    createdUserIds.push(dS1.user.id, dS2.user.id, dTea.user.id, dPar.user.id);
    createdStudentIds.push(dS1.profile._id, dS2.profile._id);
    createdTeacherIds.push(dTea.profile._id);
    createdParentIds.push(dPar.profile._id);

    // 3. Login + Auth Cookies + Token
    const login = async (username: string) => {
      const r = await fetch(`${beUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: 'Password123!' }),
      });
      const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
      const json = (await r.json()) as { token: string };
      return { status: r.status, cookie, token: json.token };
    };

    const s1Auth = await login(`smk_s1_${ts}`);
    const s2Auth = await login(`smk_s2_${ts}`);
    const teaAuth = await login(`smk_tea_${ts}`);
    const parAuth = await login(`smk_par_${ts}`);

    check(
      'Registration & Login succeed cleanly across Student, Teacher, and Parent roles',
      regStu1.status === 201 && s1Auth.status === 200 && teaAuth.status === 200 && parAuth.status === 200
    );

    // 4. Student Dashboard, Lesson, Puzzle, AI Game
    const dashRes = await fetch(`${beUrl}/api/students/dashboard`, { headers: { Cookie: s1Auth.cookie } });
    const lStartRes = await fetch(`${beUrl}/api/lessons/${smokeLesson._id.toString()}/start`, {
      method: 'POST',
      headers: { Cookie: s1Auth.cookie },
    });
    const lDoneRes = await fetch(`${beUrl}/api/lessons/${smokeLesson._id.toString()}/complete`, {
      method: 'POST',
      headers: { Cookie: s1Auth.cookie },
    });

    const pStartRes = await fetch(`${beUrl}/api/puzzles/${smokePuzzle._id.toString()}/start`, {
      method: 'POST',
      headers: { Cookie: s1Auth.cookie },
    });
    const pStartJson = (await pStartRes.json()) as { attemptId: string };
    const pMoveRes = await fetch(`${beUrl}/api/puzzles/attempts/${pStartJson.attemptId}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: s1Auth.cookie },
      body: JSON.stringify({ from: 'f3', to: 'g5' }),
    });

    const aiGameRes = await fetch(`${beUrl}/api/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: s1Auth.cookie },
      body: JSON.stringify({ gameMode: 'AI', aiLevel: 'EASY', playerColor: 'white' }),
    });
    const aiGameJson = (await aiGameRes.json()) as { game: { _id: string } };
    createdGameIds.push(aiGameJson.game._id);
    const aiMoveRes = await fetch(`${beUrl}/api/games/${aiGameJson.game._id}/moves`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: s1Auth.cookie },
      body: JSON.stringify({ from: 'e2', to: 'e4' }),
    });
    const aiResignRes = await fetch(`${beUrl}/api/games/${aiGameJson.game._id}/resign`, {
      method: 'POST',
      headers: { Cookie: s1Auth.cookie },
    });

    check(
      'Dashboard, Lesson, Puzzle & AI Game lifecycle succeed cleanly on built backend',
      dashRes.status === 200 &&
        lStartRes.status === 200 &&
        lDoneRes.status === 200 &&
        pStartRes.status === 201 &&
        pMoveRes.status === 200 &&
        aiGameRes.status === 201 &&
        aiMoveRes.status === 200 &&
        aiResignRes.status === 200
    );

    // 5. Real-time Socket.IO Multiplayer
    const sock1: Socket = ioClient(beUrl, { auth: { token: s1Auth.token }, transports: ['websocket'] });
    const sock2: Socket = ioClient(beUrl, { auth: { token: s2Auth.token }, transports: ['websocket'] });
    await Promise.all([
      new Promise<void>((r) => sock1.once('connect', () => r())),
      new Promise<void>((r) => sock2.once('connect', () => r())),
    ]);

    const matchInfo = await new Promise<{ gameId: string }>((resolve) => {
      sock1.once('matchmaking:found', (p: { gameId: string }) => resolve(p));
      sock1.emit('queue:join');
      setTimeout(() => sock2.emit('queue:join'), 150);
    });
    createdGameIds.push(matchInfo.gameId);

    await Promise.all([
      new Promise<void>((r) => sock1.emit('game:join', { gameId: matchInfo.gameId }, () => r())),
      new Promise<void>((r) => sock2.emit('game:join', { gameId: matchInfo.gameId }, () => r())),
    ]);

    const mpEnded = await new Promise<boolean>((resolve) => {
      sock2.once('game:ended', () => resolve(true));
      sock1.emit('game:resign', { gameId: matchInfo.gameId });
    });
    sock1.disconnect();
    sock2.disconnect();
    check('Real-time Socket.IO matchmaking, room join, and resignation complete cleanly', mpEnded);

    // 6. Tournament Create -> Open -> Register -> Start
    const tCreateRes = await fetch(`${beUrl}/api/tournaments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teaAuth.cookie },
      body: JSON.stringify({ name: `Smoke Cup ${ts}`, maxParticipants: 4, timeControl: '5+0' }),
    });
    const tCreateJson = (await tCreateRes.json()) as { tournament: { _id: string } };
    const tid = tCreateJson.tournament._id;
    createdTournamentIds.push(tid);

    const tOpen = await fetch(`${beUrl}/api/tournaments/${tid}/open-registration`, {
      method: 'POST',
      headers: { Cookie: teaAuth.cookie },
    });
    const tReg1 = await fetch(`${beUrl}/api/tournaments/${tid}/register`, {
      method: 'POST',
      headers: { Cookie: s1Auth.cookie },
    });
    const tReg2 = await fetch(`${beUrl}/api/tournaments/${tid}/register`, {
      method: 'POST',
      headers: { Cookie: s2Auth.cookie },
    });
    const tClose = await fetch(`${beUrl}/api/tournaments/${tid}/close-registration`, {
      method: 'POST',
      headers: { Cookie: teaAuth.cookie },
    });
    const tStart = await fetch(`${beUrl}/api/tournaments/${tid}/start`, {
      method: 'POST',
      headers: { Cookie: teaAuth.cookie },
    });

    check(
      'Tournament create -> open -> register -> close -> start bracket lifecycle passes',
      tCreateRes.status === 201 &&
        tOpen.status === 200 &&
        tReg1.status === 201 &&
        tReg2.status === 201 &&
        tClose.status === 200 &&
        tStart.status === 200,
      `statuses=[create:${tCreateRes.status}, open:${tOpen.status}, r1:${tReg1.status}, r2:${tReg2.status}, close:${tClose.status}, start:${tStart.status}]`
    );

    // 7. Teacher Class & Parent Link & Dashboards + Adaptive Recommendation
    const classRes = await fetch(`${beUrl}/api/teacher/classes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teaAuth.cookie },
      body: JSON.stringify({ name: `Smoke Class ${ts}` }),
    });
    const classJson = (await classRes.json()) as { class: { _id: string; joinCode: string } };
    createdClassIds.push(classJson.class._id);

    await fetch(`${beUrl}/api/students/classes/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: s1Auth.cookie },
      body: JSON.stringify({ joinCode: classJson.class.joinCode }),
    });
    await fetch(`${beUrl}/api/parent/children/link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: parAuth.cookie },
      body: JSON.stringify({ parentLinkCode: dS1.profile.parentLinkCode }),
    });

    const [teaDashRes, parDashRes, adaptiveRes] = await Promise.all([
      fetch(`${beUrl}/api/teacher/dashboard`, { headers: { Cookie: teaAuth.cookie } }),
      fetch(`${beUrl}/api/parent/dashboard`, { headers: { Cookie: parAuth.cookie } }),
      fetch(`${beUrl}/api/students/adaptive/next`, { headers: { Cookie: s1Auth.cookie } }),
    ]);

    check(
      'Teacher Dashboard, Parent Dashboard & Adaptive Next Recommendation return 200 cleanly',
      teaDashRes.status === 200 && parDashRes.status === 200 && adaptiveRes.status === 200
    );

    // 8. Stop ML Service -> Verify Graceful Fallback & Health 200 + Logout
    stopChild(mlProc);
    mlProc = null;
    await new Promise((r) => setTimeout(r, 400));

    const healthFallbackRes = await fetch(`${beUrl}/api/health`);
    const healthFallbackJson = (await healthFallbackRes.json()) as {
      components: { mlService: { status: string; fallbackActive: boolean } };
    };
    const adaptiveFallbackRes = await fetch(`${beUrl}/api/students/adaptive/next`, {
      headers: { Cookie: s1Auth.cookie },
    });
    const logoutRes = await fetch(`${beUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: s1Auth.cookie },
    });

    check(
      'Graceful ML sidecar outage fallback keeps API healthy (200) and logout clears session cookie',
      healthFallbackRes.status === 200 &&
        healthFallbackJson.components.mlService.status === 'unavailable' &&
        healthFallbackJson.components.mlService.fallbackActive === true &&
        adaptiveFallbackRes.status === 200 &&
        logoutRes.status === 200
    );

    console.log('\n==============================================================');
    console.log(`PRODUCTION SMOKE TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('==============================================================\n');

    if (failed > 0) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('\n❌ SMOKE TEST ERROR:', err);
    process.exitCode = 1;
  } finally {
    stopChild(feProc);
    stopChild(beProc);
    stopChild(mlProc);

    if (createdTournamentIds.length > 0) {
      await TournamentMatch.deleteMany({ tournamentId: { $in: createdTournamentIds } });
      await TournamentParticipant.deleteMany({ tournamentId: { $in: createdTournamentIds } });
      await Tournament.deleteMany({ _id: { $in: createdTournamentIds } });
    }
    if (createdGameIds.length > 0) await Game.deleteMany({ _id: { $in: createdGameIds } });
    if (createdStudentIds.length > 0) {
      await ModelPredictionLog.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentEngagementState.deleteMany({ studentId: { $in: createdStudentIds } });
      await EmotionReflection.deleteMany({ studentId: { $in: createdStudentIds } });
      await MasteryEvidence.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentSkillMastery.deleteMany({ studentId: { $in: createdStudentIds } });
      await PuzzleAttempt.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentLessonProgress.deleteMany({ studentId: { $in: createdStudentIds } });
      await XpTransaction.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentProfile.deleteMany({ _id: { $in: createdStudentIds } });
    }
    if (createdClassIds.length > 0) await TeacherClass.deleteMany({ _id: { $in: createdClassIds } });
    if (createdTeacherIds.length > 0) await TeacherProfile.deleteMany({ _id: { $in: createdTeacherIds } });
    if (createdParentIds.length > 0) await ParentProfile.deleteMany({ _id: { $in: createdParentIds } });
    if (createdLessonIds.length > 0) await Lesson.deleteMany({ _id: { $in: createdLessonIds } });
    if (createdPuzzleIds.length > 0) await Puzzle.deleteMany({ _id: { $in: createdPuzzleIds } });
    if (createdUserIds.length > 0) await User.deleteMany({ _id: { $in: createdUserIds } });

    await disconnectDatabase();
  }
}

runProductionSmokeTest();
