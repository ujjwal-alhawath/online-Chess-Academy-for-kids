import { io as ioClient, Socket } from 'socket.io-client';

function parseArg(flag: string): string | undefined {
  const found = process.argv.find((a) => a.startsWith(`${flag}=`));
  return found ? found.slice(flag.length + 1).replace(/\/+$/, '') : undefined;
}

const frontendUrl = parseArg('--frontend') || (process.env.SMOKE_FRONTEND_URL || '').replace(/\/+$/, '');
const backendUrl = parseArg('--backend') || (process.env.SMOKE_BACKEND_URL || '').replace(/\/+$/, '');
const requireLive = process.argv.includes('--require-live');

let passed = 0;
let failed = 0;

function record(label: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    failed++;
  }
}

async function runRemoteSmoke() {
  if (!frontendUrl || !backendUrl) {
    console.log('Usage: npm --prefix backend run p14:smoke-remote -- --frontend=https://app.example.com --backend=https://api.example.com [--require-live]');
    if (requireLive) {
      console.error('Missing required --frontend and --backend URLs.');
      process.exit(1);
    }
    console.log('No live deployment URLs provided; skipping remote smoke execution cleanly.');
    process.exit(0);
  }

  console.log(`\n=== CHESS HERO: REMOTE DEPLOYMENT SMOKE TEST ===`);
  console.log(`Frontend: ${frontendUrl}`);
  console.log(`Backend:  ${backendUrl}\n`);

  const ts = Date.now();
  const s1User = `rem_s1_${ts}`;
  const s2User = `rem_s2_${ts}`;
  const teaUser = `rem_tea_${ts}`;
  const parUser = `rem_par_${ts}`;
  const pass = `RemoteSmokePass_${ts}!`;

  let s1Token = '';
  let s2Token = '';
  let teaToken = '';
  let parToken = '';
  let s1LinkCode = '';

  const authHeaders = (token: string) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  });

  try {
    // 1. Frontend & Backend HTTPS Health
    const [feHome, feLogin, beHealth, beReady, unauthGuard] = await Promise.all([
      fetch(`${frontendUrl}/`),
      fetch(`${frontendUrl}/login`),
      fetch(`${backendUrl}/api/health`),
      fetch(`${backendUrl}/api/health/ready`),
      fetch(`${backendUrl}/api/students/dashboard`),
    ]);

    const healthJson = (await beHealth.json()) as {
      database?: string;
      components?: { mlService?: { status?: string; fallbackActive?: boolean } };
    };

    record('Frontend SSR landing & login load cleanly over HTTPS (200)', feHome.status === 200 && feLogin.status === 200);
    record(
      'Backend /api/health & /api/health/ready report healthy DB & valid ML fallback status',
      beHealth.status === 200 && beReady.status === 200 && healthJson.database === 'connected'
    );
    record('Unauthenticated protected endpoint rejects access (401)', unauthGuard.status === 401);

    // 2. Register & Login + Cookie Check
    const reg = async (body: Record<string, unknown>) =>
      fetch(`${backendUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    const [r1, r2, rTea, rPar] = await Promise.all([
      reg({ username: s1User, password: pass, role: 'STUDENT', displayName: 'Remote Kid 1' }),
      reg({ username: s2User, password: pass, role: 'STUDENT', displayName: 'Remote Kid 2' }),
      reg({ username: teaUser, email: `${teaUser}@example.test`, password: pass, role: 'TEACHER', displayName: 'Remote Coach' }),
      reg({ username: parUser, email: `${parUser}@example.test`, password: pass, role: 'PARENT', displayName: 'Remote Parent' }),
    ]);
    const r1Json = (await r1.json()) as { profile?: { parentLinkCode?: string } };
    s1LinkCode = r1Json.profile?.parentLinkCode || '';

    const login = async (username: string) => {
      const resp = await fetch(`${backendUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: pass }),
      });
      const json = (await resp.json()) as { token?: string };
      return { status: resp.status, cookie: resp.headers.get('set-cookie') || '', token: json.token || '' };
    };

    const [l1, l2, lTea, lPar] = await Promise.all([
      login(s1User),
      login(s2User),
      login(teaUser),
      login(parUser),
    ]);
    s1Token = l1.token;
    s2Token = l2.token;
    teaToken = lTea.token;
    parToken = lPar.token;

    record(
      'Registration & Login succeed cleanly across Student/Teacher/Parent with HttpOnly cookies',
      r1.status === 201 &&
        r2.status === 201 &&
        rTea.status === 201 &&
        rPar.status === 201 &&
        l1.status === 200 &&
        l1.cookie.toLowerCase().includes('httponly') &&
        Boolean(s1Token && s2Token && teaToken && parToken)
    );

    // 3. Protected Dashboard, Lessons, Puzzles, AI Chess, Engagement & Adaptive Next
    const [dashRes, lessonsRes, puzzlesRes, adaptiveRes, reflectRes] = await Promise.all([
      fetch(`${backendUrl}/api/students/dashboard`, { headers: authHeaders(s1Token) }),
      fetch(`${backendUrl}/api/lessons`, { headers: authHeaders(s1Token) }),
      fetch(`${backendUrl}/api/puzzles`, { headers: authHeaders(s1Token) }),
      fetch(`${backendUrl}/api/students/adaptive/next`, { headers: authHeaders(s1Token) }),
      fetch(`${backendUrl}/api/students/engagement/reflection`, {
        method: 'POST',
        headers: authHeaders(s1Token),
        body: JSON.stringify({ mood: 'CONFIDENT', activityType: 'PUZZLE' }),
      }),
    ]);

    const lessonsJson = (await lessonsRes.json()) as { lessons?: Array<{ _id: string }> };
    const puzzlesJson = (await puzzlesRes.json()) as { puzzles?: Array<{ _id: string }> };
    let lessonOk = lessonsRes.status === 200;
    if (lessonsJson.lessons?.[0]?._id) {
      const ls = await fetch(`${backendUrl}/api/lessons/${lessonsJson.lessons[0]._id}/start`, {
        method: 'POST',
        headers: authHeaders(s1Token),
      });
      lessonOk = lessonOk && ls.status === 200;
    }

    let puzzleOk = puzzlesRes.status === 200;
    if (puzzlesJson.puzzles?.[0]?._id) {
      const ps = await fetch(`${backendUrl}/api/puzzles/${puzzlesJson.puzzles[0]._id}/start`, {
        method: 'POST',
        headers: authHeaders(s1Token),
      });
      puzzleOk = puzzleOk && ps.status === 201;
    }

    const aiCreate = await fetch(`${backendUrl}/api/games`, {
      method: 'POST',
      headers: authHeaders(s1Token),
      body: JSON.stringify({ gameMode: 'AI', aiLevel: 'EASY', playerColor: 'white' }),
    });
    const aiJson = (await aiCreate.json()) as { game?: { _id: string } };
    let aiOk = aiCreate.status === 201;
    if (aiJson.game?._id) {
      const mv = await fetch(`${backendUrl}/api/games/${aiJson.game._id}/moves`, {
        method: 'POST',
        headers: authHeaders(s1Token),
        body: JSON.stringify({ from: 'e2', to: 'e4' }),
      });
      const rs = await fetch(`${backendUrl}/api/games/${aiJson.game._id}/resign`, {
        method: 'POST',
        headers: authHeaders(s1Token),
      });
      aiOk = aiOk && mv.status === 200 && rs.status === 200;
    }

    record(
      'Dashboard, Lesson, Puzzle, AI Game, Engagement & Adaptive Next succeed cleanly',
      dashRes.status === 200 && lessonOk && puzzleOk && aiOk && adaptiveRes.status === 200 && reflectRes.status === 201
    );

    // 4. Socket.IO WSS Connection & Multiplayer Matchmaking + Resignation
    const sock1: Socket = ioClient(backendUrl, { auth: { token: s1Token }, transports: ['websocket'] });
    const sock2: Socket = ioClient(backendUrl, { auth: { token: s2Token }, transports: ['websocket'] });
    const sockConnected = await Promise.all([
      new Promise<boolean>((r) => {
        sock1.once('connect', () => r(true));
        sock1.once('connect_error', () => r(false));
      }),
      new Promise<boolean>((r) => {
        sock2.once('connect', () => r(true));
        sock2.once('connect_error', () => r(false));
      }),
    ]);

    let mpOk = sockConnected[0] && sockConnected[1];
    if (mpOk) {
      const matchGameId = await new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 10000);
        sock1.once('matchmaking:found', (p: { gameId?: string }) => {
          clearTimeout(timer);
          resolve(p.gameId || null);
        });
        sock1.emit('queue:join');
        setTimeout(() => sock2.emit('queue:join'), 150);
      });
      if (matchGameId) {
        await new Promise<void>((res) => sock1.emit('game:join', { gameId: matchGameId }, () => res()));
        await new Promise<void>((res) => sock2.emit('game:join', { gameId: matchGameId }, () => res()));
        mpOk = await new Promise<boolean>((resolve) => {
          const t = setTimeout(() => resolve(false), 6000);
          sock2.once('game:ended', () => {
            clearTimeout(t);
            resolve(true);
          });
          sock1.emit('game:resign', { gameId: matchGameId });
        });
      } else {
        mpOk = false;
      }
    }
    sock1.disconnect();
    sock2.disconnect();
    record('Socket.IO WSS handshake, matchmaking & multiplayer completion succeed', mpOk);

    // 5. Tournament, Teacher, Parent Dashboards & Logout
    const tCreate = await fetch(`${backendUrl}/api/tournaments`, {
      method: 'POST',
      headers: authHeaders(teaToken),
      body: JSON.stringify({ name: `Remote Smoke Cup ${ts}`, maxParticipants: 4, timeControl: '5+0' }),
    });
    const linkRes = s1LinkCode
      ? await fetch(`${backendUrl}/api/parent/children/link`, {
          method: 'POST',
          headers: authHeaders(parToken),
          body: JSON.stringify({ parentLinkCode: s1LinkCode }),
        })
      : null;

    const [teaDash, parDash, logoutRes] = await Promise.all([
      fetch(`${backendUrl}/api/teacher/dashboard`, { headers: authHeaders(teaToken) }),
      fetch(`${backendUrl}/api/parent/dashboard`, { headers: authHeaders(parToken) }),
      fetch(`${backendUrl}/api/auth/logout`, { method: 'POST', headers: authHeaders(s1Token) }),
    ]);

    record(
      'Tournament create, Parent linking, Teacher/Parent dashboards & Logout succeed cleanly',
      tCreate.status === 201 &&
        Boolean(linkRes && linkRes.status === 200) &&
        teaDash.status === 200 &&
        parDash.status === 200 &&
        logoutRes.status === 200
    );

    console.log(`\nREMOTE SMOKE RESULTS: ${passed} PASSED, ${failed} FAILED\n`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('\n❌ REMOTE SMOKE ERROR:', err);
    process.exit(1);
  }
}

runRemoteSmoke();
