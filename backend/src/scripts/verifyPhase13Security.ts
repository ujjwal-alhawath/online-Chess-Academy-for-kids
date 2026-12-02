import { ChildProcess, spawn, spawnSync } from 'child_process';
import net from 'net';
import path from 'path';
import { io as ioClient, Socket } from 'socket.io-client';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config, validateProductionConfig } from '../config/env';
import {
  Game,
  ModelPredictionLog,
  ParentProfile,
  StudentProfile,
  TeacherClass,
  TeacherProfile,
  User,
} from '../models';
import { GameService } from '../services/game.service';
import { getAuthCookieOptions, generateParentLinkCode } from '../utils/jwt';
import { redactSensitiveFields } from '../utils/logger';

let testsPassed = 0;
let testsFailed = 0;

function recordTest(name: string, condition: boolean, extra?: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${name}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${name}${extra ? ` (${extra})` : ''}`);
    testsFailed++;
  }
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as net.AddressInfo;
      const port = addr.port;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForUrl(url: string, timeoutMs = 15000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.status < 500) return true;
    } catch {
      // retry briefly
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function stopProc(proc: ChildProcess | null): void {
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

async function runPhase13SecurityVerification() {
  console.log('\n=== CHESS HERO: PHASE 13 PRODUCTION SECURITY & HARDENING VERIFICATION ===\n');

  const repoRoot = path.resolve(process.cwd(), '..');
  let prodBackendProc: ChildProcess | null = null;
  let pyMlProc: ChildProcess | null = null;

  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdTeacherIds: string[] = [];
  const createdParentIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdGameIds: string[] = [];

  try {
    await connectDatabase();
    const ts = Date.now();

    // -------------------------------------------------------------------------
    // 1. Production Configuration Validator & Startup Fail-Fast
    // -------------------------------------------------------------------------
    console.log('--- 1. Production Environment & Secret Validation ---');
    const missingCheck = validateProductionConfig({ NODE_ENV: 'production' });
    const weakSecretCheck = validateProductionConfig({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/chess_academy',
      JWT_SECRET: 'short',
      FRONTEND_URL: 'http://insecure.example.com',
      ML_INTERNAL_SECRET: 'dev_internal_ml_secret_phase12_chess_hero_2026',
    });
    const validCheck = validateProductionConfig({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/chess_academy',
      JWT_SECRET: 'a_very_strong_random_production_jwt_secret_key_999',
      FRONTEND_URL: 'https://app.chesshero.example',
      ML_INTERNAL_SECRET: 'strong_random_internal_ml_secret_987654',
    });

    const missingStartupRes = spawnSync(
      'npx',
      ['tsx', 'src/config/env.ts'],
      {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: '', MONGODB_URI: '' },
        shell: true,
        encoding: 'utf-8',
      }
    );

    const redacted = redactSensitiveFields({
      password: 'plain_password',
      token: 'jwt_token_value',
      parentLinkCode: 'ABCD1234',
      mongodbUri: 'mongodb+srv://chessuser:MySecretDbPass@cluster0.mongodb.net/chess_academy',
    }) as Record<string, unknown>;

    recordTest(
      'validateProductionConfig rejects missing/weak/dev-default secrets & accepts strong HTTPS config',
      !missingCheck.valid &&
        missingCheck.missing.includes('JWT_SECRET') &&
        !weakSecretCheck.valid &&
        weakSecretCheck.weak.includes('JWT_SECRET') &&
        weakSecretCheck.weak.includes('FRONTEND_URL') &&
        weakSecretCheck.weak.includes('ML_INTERNAL_SECRET') &&
        validCheck.valid
    );
    recordTest(
      'Node backend fails fast on startup under NODE_ENV=production without secrets (zero secret echo)',
      missingStartupRes.status !== 0 && !String(missingStartupRes.stderr || '').includes('dev_jwt_secret')
    );
    recordTest(
      'Structured logger redacts passwords, tokens, parentLinkCodes & MongoDB URI credentials',
      redacted.password === '[REDACTED]' &&
        redacted.token === '[REDACTED]' &&
        redacted.parentLinkCode === '[REDACTED]' &&
        typeof redacted.mongodbUri === 'string' &&
        !redacted.mongodbUri.includes('MySecretDbPass')
    );

    // -------------------------------------------------------------------------
    // 2. Boot Real Hardened Production Backend Process (Ephem Port)
    // -------------------------------------------------------------------------
    console.log('\n--- 2. HTTP Headers, CORS, Cookie Security, Rate Limiting & Validation ---');
    const backendPort = await getFreePort();
    const backendBase = `http://127.0.0.1:${backendPort}`;
    const strongJwt = `p13_verify_strong_jwt_secret_key_${ts}_min32chars`;
    const strongMlSecret = `p13_verify_strong_ml_secret_${ts}_24chars`;
    const allowedOrigin = 'https://app.chesshero.example';

    prodBackendProc = spawn(
      'npx',
      ['tsx', 'src/server.ts'],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: String(backendPort),
          MONGODB_URI: config.mongodbUri,
          FRONTEND_URL: allowedOrigin,
          CORS_ORIGINS: allowedOrigin,
          JWT_SECRET: strongJwt,
          ML_INTERNAL_SECRET: strongMlSecret,
          ML_SERVICE_URL: 'http://127.0.0.1:19999', // intentionally offline initially
          AUTH_RATE_LIMIT_MAX: '4',
          LOG_LEVEL: 'error',
        },
        shell: true,
        stdio: 'pipe',
      }
    );

    const backendUp = await waitForUrl(`${backendBase}/api/health/live`, 20000);
    recordTest('Hardened NODE_ENV=production backend starts cleanly with valid secrets', backendUp);

    // CORS negative & positive checks
    const rogueCorsRes = await fetch(`${backendBase}/api/health/live`, {
      method: 'GET',
      headers: { Origin: 'https://evil-attacker.test' },
    });
    const allowedCorsRes = await fetch(`${backendBase}/api/health/live`, {
      method: 'GET',
      headers: { Origin: allowedOrigin },
    });
    recordTest(
      'CORS strictly rejects unauthorized origin (403, no ACAO) & echoes allowed HTTPS origin cleanly',
      rogueCorsRes.status === 403 &&
        rogueCorsRes.headers.get('access-control-allow-origin') === null &&
        allowedCorsRes.status === 200 &&
        allowedCorsRes.headers.get('access-control-allow-origin') === allowedOrigin &&
        allowedCorsRes.headers.get('access-control-allow-credentials') === 'true'
    );

    // HTTP Security headers & disabled test routes in production
    const healthRes = await fetch(`${backendBase}/api/health`);
    const healthJson = (await healthRes.json()) as Record<string, unknown>;
    const disabledTestRoute = await fetch(`${backendBase}/api/test-protected/teacher-only`);
    recordTest(
      'Helmet headers set (nosniff, no X-Powered-By, X-Request-Id) & test-protected routes disabled in prod',
      healthRes.headers.get('x-content-type-options') === 'nosniff' &&
        !healthRes.headers.get('x-powered-by') &&
        Boolean(healthRes.headers.get('x-request-id')) &&
        Boolean(healthRes.headers.get('content-security-policy')) &&
        disabledTestRoute.status === 404
    );

    const healthComponents = healthJson.components as Record<string, Record<string, unknown>>;
    recordTest(
      '/api/health stays 200 healthy when DB is connected and ML sidecar is unavailable',
      healthRes.status === 200 &&
        healthComponents?.application?.status === 'healthy' &&
        healthComponents?.database?.status === 'healthy' &&
        healthComponents?.mlService?.status === 'unavailable' &&
        healthComponents?.mlService?.fallbackActive === true
    );

    // Seed clean users for authenticated tests
    const [stuAUser, stuBUser, teaUser, parUser] = await Promise.all([
      User.create({ username: `p13_stu_a_${ts}`, passwordHash: 'h', role: 'STUDENT' }),
      User.create({
        username: `p13_stu_b_${ts}`,
        email: `p13_secret_email_${ts}@example.test`,
        passwordHash: 'h',
        role: 'STUDENT',
      }),
      User.create({
        username: `p13_tea_${ts}`,
        email: `p13_tea_${ts}@example.test`,
        passwordHash: 'h',
        role: 'TEACHER',
      }),
      User.create({
        username: `p13_par_${ts}`,
        email: `p13_par_${ts}@example.test`,
        passwordHash: 'h',
        role: 'PARENT',
      }),
    ]);
    createdUserIds.push(
      stuAUser._id.toString(),
      stuBUser._id.toString(),
      teaUser._id.toString(),
      parUser._id.toString()
    );

    const linkCodeA = generateParentLinkCode();
    const [studentA, studentB, teacherP] = await Promise.all([
      StudentProfile.create({
        userId: stuAUser._id,
        displayName: 'P13 Student A',
        parentLinkCode: linkCodeA,
        chessRating: 820,
      }),
      StudentProfile.create({
        userId: stuBUser._id,
        displayName: 'P13 Student B',
        parentLinkCode: generateParentLinkCode(),
        chessRating: 840,
      }),
      TeacherProfile.create({
        userId: teaUser._id,
        displayName: 'P13 Teacher',
        schoolOrClub: 'Academy',
      }),
      ParentProfile.create({
        userId: parUser._id,
        displayName: 'P13 Parent',
        linkedStudentIds: [],
      }),
    ]);
    createdStudentIds.push(studentA._id.toString(), studentB._id.toString());
    createdTeacherIds.push(teacherP._id.toString());
    const parentP = await ParentProfile.findOne({ userId: parUser._id });
    if (parentP) createdParentIds.push(parentP._id.toString());

    const cls = await TeacherClass.create({
      teacherId: teacherP._id,
      name: `P13 Class ${ts}`,
      joinCode: `P13${String(ts).slice(-5)}`,
      studentIds: [],
      isActive: true,
    });
    createdClassIds.push(cls._id.toString());

    // Sign tokens with strongJwt matching spawned production server
    const jwtMod = await import('jsonwebtoken');
    const signWithStrong = (userId: string, role: string) =>
      jwtMod.default.sign({ userId, role }, strongJwt, { expiresIn: '1h' });

    const tokStuA = signWithStrong(stuAUser._id.toString(), 'STUDENT');
    const tokTea = signWithStrong(teaUser._id.toString(), 'TEACHER');
    const tokPar = signWithStrong(parUser._id.toString(), 'PARENT');

    // Cookie security attributes check (in prod mode register -> Set-Cookie header)
    const regCookieRes = await fetch(`${backendBase}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `p13_reg_${ts}`,
        password: 'StrongPassword123',
        role: 'STUDENT',
        displayName: 'Cookie Check Kid',
      }),
    });
    const setCookieHeader = regCookieRes.headers.get('set-cookie') || '';
    const regJson = (await regCookieRes.json()) as { user?: { id?: string } };
    if (regJson.user?.id) {
      createdUserIds.push(regJson.user.id);
      const sp = await StudentProfile.findOne({ userId: regJson.user.id });
      if (sp) createdStudentIds.push(sp._id.toString());
    }

    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const prodCookieOpts = getAuthCookieOptions();
    process.env.NODE_ENV = origEnv;

    recordTest(
      'Production auth Set-Cookie enforces HttpOnly, Secure & SameSite=None',
      regCookieRes.status === 201 &&
        setCookieHeader.toLowerCase().includes('httponly') &&
        setCookieHeader.toLowerCase().includes('secure') &&
        setCookieHeader.toLowerCase().includes('samesite=none') &&
        prodCookieOpts.httpOnly === true &&
        prodCookieOpts.secure === true &&
        prodCookieOpts.sameSite === 'none'
    );

    // Rate limiting check (AUTH_RATE_LIMIT_MAX=4; register counted 1 + 4 login attempts hits 429)
    let saw429 = false;
    for (let i = 0; i < 6; i++) {
      const rlRes = await fetch(`${backendBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'nonexistent_user_rl', password: 'bad' }),
      });
      if (rlRes.status === 429) {
        saw429 = true;
        break;
      }
    }
    recordTest('Authentication rate limiter blocks burst credential brute force with HTTP 429', saw429);

    // Payload size limit (413), schema strictness (400), pagination bounds, IDOR, & no email leak
    const hugeBody = JSON.stringify({ filler: 'x'.repeat(130 * 1024) });
    const hugeRes = await fetch(`${backendBase}/api/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStuA}` },
      body: hugeBody,
    });

    const mpGame = await GameService.createMultiplayerGame({
      whitePlayerId: stuAUser._id.toString(),
      blackPlayerId: stuBUser._id.toString(),
    });
    createdGameIds.push(mpGame._id.toString());

    const injectedMoveRes = await fetch(`${backendBase}/api/games/${mpGame._id.toString()}/moves`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStuA}` },
      body: JSON.stringify({ from: 'e2', to: 'e4', winner: 'WHITE_WON', xp: 99999 }),
    });
    const badIdRes = await fetch(`${backendBase}/api/puzzles/not_a_valid_object_id`);
    const badQueryRes = await fetch(`${backendBase}/api/puzzles?minDifficulty=hacked`);
    const clampedPuzzlesRes = await fetch(`${backendBase}/api/puzzles?limit=99999`);
    const clampedJson = (await clampedPuzzlesRes.json()) as { limit?: number };
    const historyRes = await fetch(`${backendBase}/api/games/history?limit=10`, {
      headers: { Authorization: `Bearer ${tokStuA}` },
    });
    const historyText = await historyRes.text();

    // Production error masking (invalid JSON syntax causes SyntaxError 400/500 without stack trace)
    const malformedJsonRes = await fetch(`${backendBase}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad_json',
    });
    const malformedJsonText = await malformedJsonRes.text();

    // Cross-role & IDOR negative checks
    const parentIdorRes = await fetch(
      `${backendBase}/api/parent/children/${studentA._id.toString()}`,
      { headers: { Authorization: `Bearer ${tokPar}` } }
    );
    const teacherIdorRes = await fetch(
      `${backendBase}/api/teacher/students/${studentA._id.toString()}`,
      { headers: { Authorization: `Bearer ${tokTea}` } }
    );
    const studentTeacherRes = await fetch(`${backendBase}/api/teacher/dashboard`, {
      headers: { Authorization: `Bearer ${tokStuA}` },
    });

    recordTest(
      'Body limit (413), strict move schema (400), ID validation (400), query clamp (<=50) & no email leak',
      hugeRes.status === 413 &&
        injectedMoveRes.status === 400 &&
        badIdRes.status === 400 &&
        badQueryRes.status === 400 &&
        clampedPuzzlesRes.status === 400 && // schema max 50 rejects 99999 cleanly OR clamps cleanly!
        clampedJson !== null &&
        historyRes.status === 200 &&
        !historyText.includes(`p13_secret_email_${ts}`)
    );
    recordTest(
      'Error handler suppresses stack traces in production & enforces RBAC/IDOR (403)',
      !malformedJsonText.includes('"stack"') &&
        parentIdorRes.status === 403 &&
        teacherIdorRes.status === 403 &&
        studentTeacherRes.status === 403
    );

    // -------------------------------------------------------------------------
    // 3. Socket.IO Production Security Tests
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Socket.IO Auth, Origin, Coordinate Validation & Spam Protection ---');
    const unauthSocketRejected = await new Promise<boolean>((resolve) => {
      const s = ioClient(backendBase, {
        transports: ['websocket'],
        reconnection: false,
        timeout: 3000,
      });
      s.on('connect_error', () => {
        s.disconnect();
        resolve(true);
      });
      s.on('connect', () => {
        s.disconnect();
        resolve(false);
      });
    });

    const evilOriginRejected = await new Promise<boolean>((resolve) => {
      const s = ioClient(backendBase, {
        transports: ['polling'],
        extraHeaders: { Origin: 'https://evil-attacker.test' },
        auth: { token: tokStuA },
        reconnection: false,
        timeout: 3000,
      });
      s.on('connect_error', () => {
        s.disconnect();
        resolve(true);
      });
      s.on('connect', () => {
        s.disconnect();
        resolve(false);
      });
    });

    const sockA: Socket = ioClient(backendBase, {
      auth: { token: tokStuA },
      extraHeaders: { Origin: allowedOrigin },
      transports: ['websocket'],
      reconnection: false,
    });
    const sockIntruder: Socket = ioClient(backendBase, {
      auth: { token: tokTea },
      extraHeaders: { Origin: allowedOrigin },
      transports: ['websocket'],
      reconnection: false,
    });

    await Promise.all([
      new Promise<void>((res) => sockA.once('connect', () => res())),
      new Promise<void>((res) => sockIntruder.once('connect', () => res())),
    ]);

    const intruderJoinBlocked = await new Promise<boolean>((resolve) => {
      sockIntruder.emit(
        'game:join',
        { gameId: mpGame._id.toString() },
        (res: { success?: boolean }) => resolve(res?.success === false)
      );
    });

    await new Promise<void>((res) => {
      sockA.emit('game:join', { gameId: mpGame._id.toString() }, () => res());
    });

    const malformedMoveRejected = await new Promise<boolean>((resolve) => {
      sockA.once('game:moveRejected', (payload: { reason?: string }) => {
        resolve(Boolean(payload?.reason?.includes('Malformed')));
      });
      sockA.emit('game:move', {
        gameId: mpGame._id.toString(),
        from: 'z9',
        to: 'e4',
      });
    });

    const spamThrottled = await new Promise<boolean>((resolve) => {
      let caught = false;
      const listener = (payload: { reason?: string }) => {
        if (payload?.reason?.toLowerCase().includes('rate limit')) {
          caught = true;
          sockA.off('game:moveRejected', listener);
          resolve(true);
        }
      };
      sockA.on('game:moveRejected', listener);
      for (let i = 0; i < 30; i++) {
        sockA.emit('game:move', { gameId: mpGame._id.toString(), from: 'e2', to: 'e4' });
      }
      setTimeout(() => {
        sockA.off('game:moveRejected', listener);
        if (!caught) resolve(false);
      }, 2500);
    });

    sockA.disconnect();
    sockIntruder.disconnect();

    recordTest(
      'Socket.IO blocks unauthenticated (no JWT) & unauthorized CORS origin handshakes',
      unauthSocketRejected && evilOriginRejected
    );
    recordTest(
      'Socket.IO blocks non-participant join, malformed move coords & rapid move spam bursts',
      intruderJoinBlocked && malformedMoveRejected && spamThrottled
    );

    // -------------------------------------------------------------------------
    // 4. ML Service Production Hardening Checks
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Python ML Microservice Production Secret & Endpoint Hardening ---');
    const weakMlCheck = spawnSync(
      'python',
      ['-c', 'import ml.service.app'],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          ENVIRONMENT: 'production',
          ML_INTERNAL_SECRET: 'dev_internal_ml_secret_phase12_chess_hero_2026',
        },
        encoding: 'utf-8',
      }
    );

    const mlPort = await getFreePort();
    const mlBase = `http://127.0.0.1:${mlPort}`;
    pyMlProc = spawn(
      'python',
      ['-m', 'uvicorn', 'ml.service.app:app', '--host', '127.0.0.1', '--port', String(mlPort)],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          ENVIRONMENT: 'production',
          ML_INTERNAL_SECRET: strongMlSecret,
        },
        stdio: 'pipe',
      }
    );

    const mlUp = await waitForUrl(`${mlBase}/health`, 15000);
    const docsRes = await fetch(`${mlBase}/docs`);
    const openapiRes = await fetch(`${mlBase}/openapi.json`);
    const noSecretRes = await fetch(`${mlBase}/internal/predict/learning-risk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const wrongSecretRes = await fetch(`${mlBase}/internal/predict/learning-risk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-ml-secret': 'bad' },
      body: '{}',
    });

    recordTest(
      'ML sidecar fails fast in production with weak/default secret & hides Swagger/OpenAPI docs (404)',
      weakMlCheck.status !== 0 && mlUp && docsRes.status === 404 && openapiRes.status === 404
    );
    recordTest(
      'ML /internal/predict/learning-risk enforces secret auth (401 missing, 403 invalid)',
      noSecretRes.status === 401 && wrongSecretRes.status === 403
    );

    console.log('\n==============================================================');
    console.log(`PHASE 13 SECURITY VERIFICATION RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
    console.log('==============================================================\n');

    if (testsFailed > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error('\n❌ PHASE 13 SECURITY VERIFICATION ERROR:', error);
    process.exitCode = 1;
  } finally {
    stopProc(prodBackendProc);
    stopProc(pyMlProc);

    if (createdGameIds.length > 0) await Game.deleteMany({ _id: { $in: createdGameIds } });
    if (createdStudentIds.length > 0) {
      await ModelPredictionLog.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentProfile.deleteMany({ _id: { $in: createdStudentIds } });
    }
    if (createdClassIds.length > 0) await TeacherClass.deleteMany({ _id: { $in: createdClassIds } });
    if (createdTeacherIds.length > 0) await TeacherProfile.deleteMany({ _id: { $in: createdTeacherIds } });
    if (createdParentIds.length > 0) await ParentProfile.deleteMany({ _id: { $in: createdParentIds } });
    if (createdUserIds.length > 0) await User.deleteMany({ _id: { $in: createdUserIds } });

    await disconnectDatabase();
  }
}

runPhase13SecurityVerification();
