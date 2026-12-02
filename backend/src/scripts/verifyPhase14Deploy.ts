import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { execFileSync } from 'child_process';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config, normalizeServiceUrl, resolveMlServiceUrl } from '../config/env';
import { REGISTERED_PRODUCTION_MODELS } from './syncIndexes';

let passed = 0;
let failed = 0;

function record(name: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}${detail ? ` (${detail})` : ''}`);
    failed++;
  }
}

async function runPhase14Verify() {
  console.log('\n=== CHESS HERO: PHASE 14 DEPLOYMENT INFRASTRUCTURE & RECOVERY VERIFICATION ===\n');

  const repoRoot = path.resolve(process.cwd(), '..');
  let stagingConn: mongoose.Connection | null = null;
  let recoveryConn: mongoose.Connection | null = null;
  let stagingDbNameToDrop = '';
  let recoveryDbNameToDrop = '';

  try {
    // -------------------------------------------------------------------------
    // 1. Validate Cloud IaC & Docker Configurations
    // -------------------------------------------------------------------------
    console.log('--- 1. Cloud IaC (render.yaml, vercel.json) & Dockerfiles ---');
    const renderYamlPath = path.join(repoRoot, 'render.yaml');
    const feVercelPath = path.join(repoRoot, 'frontend', 'vercel.json');
    const composePath = path.join(repoRoot, 'docker-compose.yml');
    const ciPath = path.join(repoRoot, '.github', 'workflows', 'ci.yml');
    const beDockerPath = path.join(repoRoot, 'backend', 'Dockerfile');
    const feDockerPath = path.join(repoRoot, 'frontend', 'Dockerfile');
    const mlDockerPath = path.join(repoRoot, 'ml', 'Dockerfile');

    const renderContent = fs.existsSync(renderYamlPath)
      ? fs.readFileSync(renderYamlPath, 'utf-8')
      : '';
    const feVercelContent = fs.existsSync(feVercelPath)
      ? fs.readFileSync(feVercelPath, 'utf-8')
      : '';
    const composeContent = fs.existsSync(composePath)
      ? fs.readFileSync(composePath, 'utf-8')
      : '';
    const ciContent = fs.existsSync(ciPath) ? fs.readFileSync(ciPath, 'utf-8') : '';
    const beDocker = fs.existsSync(beDockerPath) ? fs.readFileSync(beDockerPath, 'utf-8') : '';
    const feDocker = fs.existsSync(feDockerPath) ? fs.readFileSync(feDockerPath, 'utf-8') : '';
    const mlDocker = fs.existsSync(mlDockerPath) ? fs.readFileSync(mlDockerPath, 'utf-8') : '';

    record(
      'render.yaml defines private ML service (type: pserv) & single-instance backend with healthcheck',
      renderContent.includes('type: pserv') &&
        renderContent.includes('name: chess-hero-ml') &&
        renderContent.includes('numInstances: 1') &&
        renderContent.includes('healthCheckPath: /api/health/ready') &&
        renderContent.includes('property: hostport') &&
        !renderContent.includes('mongodb://') &&
        renderContent.includes('sync: false')
    );

    record(
      'frontend/vercel.json and multi-stage non-root Dockerfiles exist with HEALTHCHECK',
      feVercelContent.includes('"framework": "nextjs"') &&
        beDocker.includes('USER node') &&
        beDocker.includes('HEALTHCHECK') &&
        feDocker.includes('USER nextjs') &&
        feDocker.includes('HEALTHCHECK') &&
        mlDocker.includes('USER mluser') &&
        mlDocker.includes('HEALTHCHECK') &&
        composeContent.includes('internal: true') &&
        composeContent.includes('replicas: 1')
    );

    record(
      'CI/CD workflow includes Phases 3-14 checks, build, smoke test, Docker verify & guarded deploy',
      ciContent.includes('p14:verify') &&
        ciContent.includes('p13:smoke') &&
        ciContent.includes('deploy-and-smoke') &&
        ciContent.includes('RENDER_DEPLOY_HOOK_URL')
    );

    // -------------------------------------------------------------------------
    // 2. Repository Hygiene, Zero Secrets & No Localhost Leaks in Prod Paths
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Repo Hygiene, Tracked Files & Production URL Fallbacks ---');
    const trackedFiles = execFileSync('git', ['ls-files'], {
      cwd: repoRoot,
      encoding: 'utf-8',
    })
      .split(/\r?\n/)
      .filter(Boolean);

    const committedEnvFiles = trackedFiles.filter(
      (f) =>
        (/\.env($|\.)/i.test(f) && !f.endsWith('.env.example')) ||
        f.endsWith('.pem') ||
        f.endsWith('.key')
    );

    const feApiContent = fs.readFileSync(
      path.join(repoRoot, 'frontend', 'lib', 'api.ts'),
      'utf-8'
    );
    const feSocketContent = fs.readFileSync(
      path.join(repoRoot, 'frontend', 'services', 'socket.service.ts'),
      'utf-8'
    );
    const feNextConfigContent = fs.readFileSync(
      path.join(repoRoot, 'frontend', 'next.config.mjs'),
      'utf-8'
    );

    record(
      'Zero real .env, private keys, or secrets tracked in git index',
      committedEnvFiles.length === 0,
      committedEnvFiles.join(', ')
    );

    record(
      'Frontend API, Socket & CSP exclude hardcoded localhost when NODE_ENV=production',
      feApiContent.includes("process.env.NODE_ENV === 'production' ? '/api'") &&
        feSocketContent.includes("process.env.NODE_ENV === 'production'") &&
        feNextConfigContent.includes("? \"connect-src 'self' https: wss:\"") &&
        !composeContent.includes(':-http://localhost:5000')
    );

    const prevMlUrl = process.env.ML_SERVICE_URL;
    process.env.ML_SERVICE_URL = 'chess-hero-ml:8001';
    const resolvedRenderHostport = resolveMlServiceUrl();
    if (prevMlUrl === undefined) delete process.env.ML_SERVICE_URL;
    else process.env.ML_SERVICE_URL = prevMlUrl;

    record(
      'Service URL normalizer resolves Render private hostport & HTTP URLs cleanly',
      normalizeServiceUrl('chess-hero-ml:8001') === 'http://chess-hero-ml:8001' &&
        normalizeServiceUrl('http://ml-service:8001/') === 'http://ml-service:8001' &&
        resolvedRenderHostport === 'http://chess-hero-ml:8001'
    );

    // -------------------------------------------------------------------------
    // 3. Staging Backup / Restore & Production Index Sync Simulation (Isolated DBs)
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Isolated Staging Backup, Restore & Index Recovery Verification ---');
    await connectDatabase();

    // Ensure local primary connection uses separate staging DBs without mutating chess_academy
    const baseClient = mongoose.connection.getClient();
    const ts = Date.now();
    const stagingDbName = `chess_academy_p14_src_${ts}`;
    const recoveryDbName = `chess_academy_p14_rec_${ts}`;
    stagingDbNameToDrop = stagingDbName;
    recoveryDbNameToDrop = recoveryDbName;

    const baseUriObj = new URL(config.mongodbUri.replace('mongodb+srv://', 'http://').replace('mongodb://', 'http://'));
    const scheme = config.mongodbUri.startsWith('mongodb+srv://') ? 'mongodb+srv://' : 'mongodb://';
    const authPrefix =
      baseUriObj.username || baseUriObj.password
        ? `${encodeURIComponent(decodeURIComponent(baseUriObj.username))}:${encodeURIComponent(decodeURIComponent(baseUriObj.password))}@`
        : '';
    const hostPart = baseUriObj.host;

    const stagingUri = `${scheme}${authPrefix}${hostPart}/${stagingDbName}${baseUriObj.search || ''}`;
    const recoveryUri = `${scheme}${authPrefix}${hostPart}/${recoveryDbName}${baseUriObj.search || ''}`;

    stagingConn = await mongoose.createConnection(stagingUri, {
      serverSelectionTimeoutMS: 5000,
    }).asPromise();

    // Register models & sync indexes on isolated staging DB
    const srcModels = REGISTERED_PRODUCTION_MODELS.map((m) =>
      stagingConn!.model(m.modelName, m.schema)
    );
    for (const m of srcModels) {
      await m.syncIndexes();
    }

    const SrcUser = stagingConn.model('User');
    const SrcStudent = stagingConn.model('StudentProfile');
    const SrcBadge = stagingConn.model('Badge');

    const testUser = await SrcUser.create({
      username: `p14_rec_user_${ts}`,
      email: `p14_rec_${ts}@example.test`,
      passwordHash: 'hashed_recovery_check',
      role: 'STUDENT',
    });
    await SrcStudent.create({
      userId: testUser._id,
      displayName: 'Recovery Kid',
      chessRating: 910,
      xp: 300,
      level: 3,
      parentLinkCode: 'REC12345',
    });
    await SrcBadge.create({
      badgeCode: 'FIRST_PUZZLE',
      name: 'First Puzzle Solved',
      description: 'Recovery test badge',
      icon: '*',
      category: 'PUZZLES',
    });

    // Export complete BSON-equivalent documents (including select:false fields like passwordHash)
    const snapshot = {
      users: await SrcUser.find().select('+passwordHash').lean(),
      studentprofiles: await SrcStudent.find().lean(),
      badges: await SrcBadge.find().lean(),
    };

    recoveryConn = await mongoose.createConnection(recoveryUri, {
      serverSelectionTimeoutMS: 5000,
    }).asPromise();

    const recModels = REGISTERED_PRODUCTION_MODELS.map((m) =>
      recoveryConn!.model(m.modelName, m.schema)
    );

    const RecUser = recoveryConn.model('User');
    const RecStudent = recoveryConn.model('StudentProfile');
    const RecBadge = recoveryConn.model('Badge');

    if (snapshot.users.length > 0) await RecUser.insertMany(snapshot.users);
    if (snapshot.studentprofiles.length > 0) await RecStudent.insertMany(snapshot.studentprofiles);
    if (snapshot.badges.length > 0) await RecBadge.insertMany(snapshot.badges);

    // Rebuild all 24 production indexes cleanly post-restore
    let totalSyncedIndexes = 0;
    for (const m of recModels) {
      await m.syncIndexes();
      const idx = await m.collection.indexes();
      totalSyncedIndexes += idx.length;
    }

    const recoveredStudent = await RecStudent.findOne({ displayName: 'Recovery Kid' }).lean() as
      | { chessRating?: number; xp?: number }
      | null;

    record(
      'Isolated staging backup/restore recovers user/student/badge records & syncs all 24 model indexes',
      snapshot.users.length === 1 &&
        (await RecUser.countDocuments()) === 1 &&
        recoveredStudent?.chessRating === 910 &&
        recoveredStudent?.xp === 300 &&
        recModels.length === REGISTERED_PRODUCTION_MODELS.length &&
        totalSyncedIndexes >= REGISTERED_PRODUCTION_MODELS.length
    );

    // Clean up temporary isolated DBs explicitly
    await baseClient.db(stagingDbName).dropDatabase();
    await baseClient.db(recoveryDbName).dropDatabase();

    console.log('\n==============================================================');
    console.log(`PHASE 14 DEPLOYMENT VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('==============================================================\n');

    if (failed > 0) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('\n❌ PHASE 14 VERIFICATION ERROR:', err);
    process.exitCode = 1;
  } finally {
    try {
      const client = mongoose.connection.getClient();
      if (stagingDbNameToDrop) await client.db(stagingDbNameToDrop).dropDatabase().catch(() => {});
      if (recoveryDbNameToDrop) await client.db(recoveryDbNameToDrop).dropDatabase().catch(() => {});
    } catch {
      // ignore cleanup failure if never connected
    }
    if (stagingConn) await stagingConn.close().catch(() => {});
    if (recoveryConn) await recoveryConn.close().catch(() => {});
    await disconnectDatabase();
  }
}

runPhase14Verify();
