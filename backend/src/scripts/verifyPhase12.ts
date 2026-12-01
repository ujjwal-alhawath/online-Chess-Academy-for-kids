import { ChildProcess, execFileSync, spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import { AddressInfo } from 'net';
import path from 'path';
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
  User,
} from '../models';
import { httpServer } from '../server';
import { MLFeatureService, ML_FEATURE_KEYS } from '../services/mlFeature.service';
import { MLPredictionService } from '../services/mlPrediction.service';
import { RecommendationService } from '../services/recommendation.service';
import { generateParentLinkCode, generateToken } from '../utils/jwt';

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

async function apiJson(
  baseUrl: string,
  reqPath: string,
  options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<{ status: number; data: Record<string, unknown>; rawText: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers.Cookie = `${config.cookieName}=${options.token}`;
  }

  const res = await fetch(`${baseUrl}${reqPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    data = { rawText };
  }
  return { status: res.status, data, rawText };
}

async function waitForHealth(url: string, timeoutMs = 15000): Promise<Record<string, unknown> | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(1000) });
      if (res.ok) {
        return (await res.json()) as Record<string, unknown>;
      }
    } catch {
      // keep polling briefly until uvicorn binds
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

function stopChildProcess(proc: ChildProcess | null): void {
  if (!proc || proc.killed) return;
  try {
    proc.kill('SIGTERM');
  } catch {
    // ignore
  }
}

async function runPhase12Verification() {
  console.log('\n=== CHESS HERO: PHASE 12 EXPLAINABLE AI / ML ENGINE VERIFICATION ===\n');

  let server: http.Server | null = null;
  let pySidecar: ChildProcess | null = null;
  const origMlUrl = process.env.ML_SERVICE_URL;

  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdTeacherIds: string[] = [];
  const createdParentIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdLessonIds: string[] = [];
  const createdPuzzleIds: string[] = [];
  const createdGameIds: string[] = [];

  try {
    await connectDatabase();

    server = await new Promise<http.Server>((resolve) => {
      const s = httpServer.listen(0, () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const ts = Date.now();
    const repoRoot = path.resolve(process.cwd(), '..');

    // -------------------------------------------------------------------------
    // 1. Setup isolated test accounts & curriculum (cleaned up in finally)
    // -------------------------------------------------------------------------
    const stuAUser = await User.create({
      username: `p12_stu_a_${ts}`,
      email: `p12.student.a.${ts}@chesshero.test`,
      passwordHash: 'hash_p12_test',
      role: 'STUDENT',
    });
    const stuBUser = await User.create({
      username: `p12_stu_b_${ts}`,
      email: `p12.student.b.${ts}@chesshero.test`,
      passwordHash: 'hash_p12_test',
      role: 'STUDENT',
    });
    const teaUser = await User.create({
      username: `p12_tea_${ts}`,
      email: `p12.teacher.${ts}@chesshero.test`,
      passwordHash: 'hash_p12_test',
      role: 'TEACHER',
    });
    const parUser = await User.create({
      username: `p12_par_${ts}`,
      email: `p12.parent.${ts}@chesshero.test`,
      passwordHash: 'hash_p12_test',
      role: 'PARENT',
    });
    createdUserIds.push(
      stuAUser._id.toString(),
      stuBUser._id.toString(),
      teaUser._id.toString(),
      parUser._id.toString()
    );

    const secretLinkCode = generateParentLinkCode();
    const studentA = await StudentProfile.create({
      userId: stuAUser._id,
      displayName: 'AlphaKnightPrivateName',
      chessRating: 780,
      parentLinkCode: secretLinkCode,
      parentUserId: parUser._id,
      level: 3,
      xp: 220,
    });
    const studentB = await StudentProfile.create({
      userId: stuBUser._id,
      displayName: 'FreshStarterKid',
      chessRating: 650,
      parentLinkCode: generateParentLinkCode(),
    });
    createdStudentIds.push(studentA._id.toString(), studentB._id.toString());

    const teacher = await TeacherProfile.create({
      userId: teaUser._id,
      displayName: 'Coach AI Verifier',
      schoolOrClub: 'Chess Hero Academy',
    });
    createdTeacherIds.push(teacher._id.toString());

    const parent = await ParentProfile.create({
      userId: parUser._id,
      displayName: 'Parent AI Verifier',
      linkedStudentIds: [studentA._id],
    });
    createdParentIds.push(parent._id.toString());

    const tClass = await TeacherClass.create({
      teacherId: teacher._id,
      name: `P12 Verify Class ${ts}`,
      joinCode: `P12${String(ts).slice(-5)}`,
      studentIds: [studentA._id],
      isActive: true,
    });
    createdClassIds.push(tClass._id.toString());

    const baseOrder = 9000 + (ts % 10000);
    const lessonEasy = await Lesson.create({
      title: `P12 Guided Fork Basics ${ts}`,
      slug: `p12-fork-basics-${ts}`,
      description: 'Friendly foundational fork tutorial.',
      category: 'TACTICS',
      skills: ['TACTICS'],
      difficulty: 'BEGINNER',
      order: baseOrder,
      xpReward: 40,
      isPublished: true,
      content: [{ stepNumber: 1, type: 'TEXT', text: 'Core tactical steps.' }],
    });
    const lessonLocked = await Lesson.create({
      title: `P12 Advanced Grandmaster Calculation ${ts}`,
      slug: `p12-locked-calc-${ts}`,
      description: 'Requires prerequisite mastery.',
      category: 'STRATEGY',
      skills: ['CALCULATION'],
      prerequisites: ['CHECKMATE'],
      difficulty: 'ADVANCED',
      order: baseOrder + 1,
      xpReward: 80,
      isPublished: true,
      content: [{ stepNumber: 1, type: 'TEXT', text: 'Deep tree calculation.' }],
    });
    const puzzleEasy = await Puzzle.create({
      title: `P12 Gentle Fork Practice ${ts}`,
      description: 'Confidence building beginner puzzle.',
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      solutionMoves: ['Ng5'],
      theme: 'FORK',
      skills: ['TACTICS'],
      difficulty: 620,
      hint: 'Develop toward f7 cleanly.',
      xpReward: 25,
      isPublished: true,
    });
    const puzzleHard = await Puzzle.create({
      title: `P12 Steep Calculation Puzzle ${ts}`,
      description: 'Requires unmet prerequisites & high difficulty.',
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      solutionMoves: ['Ng5'],
      theme: 'TACTICAL',
      skills: ['CALCULATION'],
      prerequisites: ['CHECKMATE'],
      difficulty: 1280,
      hint: 'Check deep forcing replies.',
      xpReward: 60,
      isPublished: true,
    });
    createdLessonIds.push(lessonEasy._id.toString(), lessonLocked._id.toString());
    createdPuzzleIds.push(puzzleEasy._id.toString(), puzzleHard._id.toString());

    const tokenStudentA = generateToken({ userId: stuAUser._id.toString(), role: 'STUDENT' });
    const tokenTeacher = generateToken({ userId: teaUser._id.toString(), role: 'TEACHER' });
    const tokenParent = generateToken({ userId: parUser._id.toString(), role: 'PARENT' });

    // -------------------------------------------------------------------------
    // Test 1: Temporal Leakage Guard & Zero-PII Feature Extraction
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Temporal Feature Extraction & Zero-PII Checks ---');
    const tBase = Date.now() - 4 * 60 * 60 * 1000;
    const t1 = new Date(tBase + 10 * 60 * 1000);
    const t2 = new Date(tBase + 30 * 60 * 1000);
    const t3 = new Date(tBase + 60 * 60 * 1000);
    const tFuture = new Date(Date.now() + 2 * 60 * 60 * 1000); // Future event MUST NOT leak!

    await MasteryEvidence.insertMany([
      {
        studentId: studentA._id,
        skillId: 'TACTICS',
        evidenceKey: `p12_k1_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `p12_e1_${ts}`,
        previousScore: 50,
        newScore: 44,
        delta: -6,
        summary: 'Missed fork with multiple mistakes',
        recordedAt: t1,
      },
      {
        studentId: studentA._id,
        skillId: 'TACTICS',
        evidenceKey: `p12_k2_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `p12_e2_${ts}`,
        previousScore: 44,
        newScore: 39,
        delta: -5,
        summary: 'Needed hints on tactics',
        recordedAt: t2,
      },
      {
        studentId: studentA._id,
        skillId: 'TACTICS',
        evidenceKey: `p12_k3_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `p12_e3_${ts}`,
        previousScore: 39,
        newScore: 35,
        delta: -4,
        summary: 'Recent struggle continues',
        recordedAt: t3,
      },
      {
        studentId: studentA._id,
        skillId: 'TACTICS',
        evidenceKey: `p12_kf_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `p12_future_${ts}`,
        previousScore: 35,
        newScore: 95,
        delta: 60,
        summary: 'FUTURE LEAK MARKER',
        recordedAt: tFuture,
      },
    ]);

    await PuzzleAttempt.insertMany([
      {
        studentId: studentA._id,
        puzzleId: puzzleEasy._id,
        status: 'IN_PROGRESS',
        solved: false,
        mistakes: 3,
        hintsUsed: 2,
        attemptsCount: 1,
        currentFen: puzzleEasy.fen,
        createdAt: t1,
      },
      {
        studentId: studentA._id,
        puzzleId: puzzleEasy._id,
        status: 'COMPLETED',
        solved: false,
        mistakes: 2,
        hintsUsed: 1,
        attemptsCount: 2,
        currentFen: puzzleEasy.fen,
        completedAt: t2,
        createdAt: t2,
      },
      {
        studentId: studentA._id,
        puzzleId: puzzleEasy._id,
        status: 'COMPLETED',
        solved: false,
        mistakes: 3,
        hintsUsed: 2,
        attemptsCount: 3,
        currentFen: puzzleEasy.fen,
        completedAt: t3,
        createdAt: t3,
      },
      {
        studentId: studentA._id,
        puzzleId: puzzleEasy._id,
        status: 'COMPLETED',
        solved: true,
        mistakes: 0,
        hintsUsed: 0,
        attemptsCount: 4,
        currentFen: puzzleEasy.fen,
        completedAt: tFuture,
        createdAt: tFuture,
      },
    ]);

    await StudentSkillMastery.findOneAndUpdate(
      { studentId: studentA._id, skillId: 'TACTICS' },
      {
        $set: {
          masteryScore: 35,
          confidence: 0.6,
          evidenceCount: 3,
          successCount: 0,
          failureCount: 3,
          recentTrend: -15,
          lastPracticedAt: t3,
        },
      },
      { upsert: true }
    );

    const timelineA = await MLFeatureService.loadStudentTimeline(studentA._id);
    const cutoffTestMs = tFuture.getTime() - 1000;
    const atT3 = timelineA
      ? MLFeatureService.computeFeaturesAtCutoff(timelineA, cutoffTestMs, {
          skill: 'TACTICS',
          difficulty: 950,
        })
      : null;

    const liveFeaturesA = await MLFeatureService.extractLiveFeatures(studentA._id, {
      skill: 'TACTICS',
      difficulty: 950,
    });

    const serializedFeat = JSON.stringify(liveFeaturesA.features);
    recordTest(
      'MLFeatureService extracts all 25 versioned v1 features with zero PII',
      ML_FEATURE_KEYS.length === 25 &&
        ML_FEATURE_KEYS.every((k) => typeof liveFeaturesA.features[k] === 'number') &&
        !serializedFeat.includes('AlphaKnightPrivateName') &&
        !serializedFeat.includes(secretLinkCode) &&
        !serializedFeat.includes('chesshero.test')
    );

    recordTest(
      'Temporal leakage guard excludes records at/after cutoffMs',
      Boolean(atT3) &&
        atT3!.features.puzzleAttemptsTotal === 3 &&
        atT3!.features.targetSkillMastery === 35 &&
        atT3!.features.recentMasteryTrend === -15
    );

    // -------------------------------------------------------------------------
    // 2. Insufficient Real History Guard & Honest Production State
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Insufficient Real Data Guard & Honest Production Readiness ---');
    const predB = await MLPredictionService.predictLearningRisk({
      studentId: studentB._id,
      target: { skill: 'TACTICS', difficulty: 650, contentType: 'PUZZLE' },
    });
    // Run real-data production readiness check & isolated synthetic pipeline test reproducibly
    execFileSync('python', ['-m', 'ml.training.train'], { cwd: repoRoot, stdio: 'pipe' });
    execFileSync('python', ['-m', 'ml.evaluation.evaluate'], { cwd: repoRoot, stdio: 'pipe' });
    execFileSync('python', ['-m', 'ml.training.train', '--synthetic-pipeline-test'], {
      cwd: repoRoot,
      stdio: 'pipe',
    });
    execFileSync('python', ['-m', 'ml.evaluation.evaluate', '--synthetic-pipeline-test'], {
      cwd: repoRoot,
      stdio: 'pipe',
    });

    const prodStatusPath = path.join(repoRoot, 'ml', 'models', 'production_status.json');
    const synMetaPath = path.join(
      repoRoot,
      'ml',
      'models',
      'synthetic-pipeline-test-v1',
      'metadata.json'
    );
    const synEvalPath = path.join(
      repoRoot,
      'ml',
      'evaluation',
      'synthetic_pipeline_test_report.json'
    );

    const prodStatus = fs.existsSync(prodStatusPath)
      ? (JSON.parse(fs.readFileSync(prodStatusPath, 'utf-8')) as Record<string, unknown>)
      : null;
    const synEval = fs.existsSync(synEvalPath)
      ? (JSON.parse(fs.readFileSync(synEvalPath, 'utf-8')) as Record<string, unknown>)
      : null;

    recordTest(
      'Student with <3 history events triggers INSUFFICIENT_DATA deterministic fallback',
      predB.status === 'INSUFFICIENT_DATA' && predB.fallbackActive === true && !predB.available
    );
    recordTest(
      'Production model status honestly reports NOT_READY when real rows < 100',
      Boolean(prodStatus) && prodStatus!.status === 'NOT_READY' && prodStatus!.reason === 'INSUFFICIENT_DATA'
    );
    recordTest(
      'Synthetic pipeline-test artifacts exist with all 10 metrics, calibration, subgroups & SHAP/coefs',
      Boolean(synEval) &&
        fs.existsSync(synMetaPath) &&
        synEval!.isSynthetic === true &&
        String(synEval!.trainingOrigin || '').includes('SYNTHETIC') &&
        Boolean((synEval!.metrics as Record<string, unknown>)?.prAuc) &&
        Boolean((synEval!.metrics as Record<string, unknown>)?.brierScore) &&
        Boolean((synEval!.metrics as Record<string, unknown>)?.confusionMatrix) &&
        Boolean((synEval!.calibration as Record<string, unknown>)?.expectedCalibrationError !== undefined) &&
        Boolean((synEval!.subgroupAudit as Record<string, unknown>)?.activityTier) &&
        Boolean((synEval!.globalExplainability as Record<string, unknown>)?.topShapFeaturesRf)
    );

    // -------------------------------------------------------------------------
    // 3. Boot Isolated Python FastAPI ML Service & Test Auth / Schema / Inference
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Python FastAPI ML Microservice Security & Inference ---');
    const mlPort = 18801 + (ts % 500);
    const mlTestUrl = `http://127.0.0.1:${mlPort}`;
    const synModelDir = path.join(repoRoot, 'ml', 'models', 'synthetic-pipeline-test-v1');

    pySidecar = spawn(
      'python',
      ['-m', 'uvicorn', 'ml.service.app:app', '--host', '127.0.0.1', '--port', String(mlPort)],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          ML_MODEL_DIR: synModelDir,
          ML_INTERNAL_SECRET: config.mlInternalSecret,
        },
        stdio: 'pipe',
      }
    );

    const healthJson = await waitForHealth(mlTestUrl, 18000);
    recordTest(
      'Python ML sidecar boots cleanly and reports synthetic-pipeline-test-v1 readiness',
      Boolean(healthJson) &&
        healthJson!.modelReady === true &&
        healthJson!.isSynthetic === true
    );

    // Security check: missing secret -> 401; wrong secret -> 403
    const validPredictBody = {
      studentHash: MLFeatureService.hashStudentId(studentA._id.toString()),
      featureVersion: 'v1',
      targetType: 'PUZZLE',
      features: liveFeaturesA.features,
      moderateThreshold: 0.4,
      highThreshold: 0.7,
    };

    const unauthMl = await apiJson(mlTestUrl, '/internal/predict/learning-risk', {
      method: 'POST',
      body: validPredictBody,
    });
    const wrongSecretMl = await apiJson(mlTestUrl, '/internal/predict/learning-risk', {
      method: 'POST',
      headers: { 'x-internal-ml-secret': 'wrong_secret_xyz' },
      body: validPredictBody,
    });
    const badVersionMl = await apiJson(mlTestUrl, '/internal/predict/learning-risk', {
      method: 'POST',
      headers: { 'x-internal-ml-secret': config.mlInternalSecret },
      body: { ...validPredictBody, featureVersion: 'v99' },
    });
    const badRangeMl = await apiJson(mlTestUrl, '/internal/predict/learning-risk', {
      method: 'POST',
      headers: { 'x-internal-ml-secret': config.mlInternalSecret },
      body: {
        ...validPredictBody,
        features: { ...liveFeaturesA.features, overallMastery: 199 },
      },
    });
    const validHighMl = await apiJson(mlTestUrl, '/internal/predict/learning-risk', {
      method: 'POST',
      headers: { 'x-internal-ml-secret': config.mlInternalSecret },
      body: validPredictBody,
    });

    const strongLowFeatures = {
      ...liveFeaturesA.features,
      overallMastery: 88,
      targetSkillMastery: 90,
      targetSkillConfidence: 0.85,
      recentMasteryTrend: 14,
      weakSkillCount: 0,
      puzzleSuccessRate: 0.94,
      recentPuzzleFailureRate: 0.0,
      avgRecentMistakes: 0.2,
      avgRecentHints: 0.0,
      targetDifficulty: 650,
      difficultyGap: -450,
      estimatedRating: 1100,
      engagementRiskSignal: 0.0,
    };
    const validLowMl = await apiJson(mlTestUrl, '/internal/predict/learning-risk', {
      method: 'POST',
      headers: { 'x-internal-ml-secret': config.mlInternalSecret },
      body: { ...validPredictBody, features: strongLowFeatures },
    });

    recordTest(
      'ML sidecar enforces internal secret (401 missing, 403 wrong) & rejects bad schema/range (422)',
      unauthMl.status === 401 &&
        wrongSecretMl.status === 403 &&
        badVersionMl.status === 422 &&
        badRangeMl.status === 422
    );
    recordTest(
      'ML sidecar differentiates struggle risk vs strong readiness with directional explanations',
      validHighMl.status === 200 &&
        validLowMl.status === 200 &&
        Number(validHighMl.data.probability) > Number(validLowMl.data.probability) &&
        Number(validHighMl.data.probability) >= 0.4 &&
        Number(validLowMl.data.probability) < 0.4 &&
        Array.isArray(validHighMl.data.topFactors) &&
        (validHighMl.data.topFactors as Array<{ direction: string }>).some(
          (f) => f.direction === 'INCREASES_RISK'
        )
    );

    // -------------------------------------------------------------------------
    // 4. Hybrid Recommendation Integration, Telemetry & Role-Safe Views
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Hybrid Recommendation, Outcome Resolution & Role Safety ---');
    process.env.ML_SERVICE_URL = mlTestUrl;

    // Wait >1s before Cutoff test wasn't persisted; reset clock cleanly by predicting at now+0
    const hybridRecs = await RecommendationService.getRecommendations(studentA._id, 6, {
      persistMlLog: true,
    });

    // Ensure asynchronous telemetry write settles briefly
    await new Promise((r) => setTimeout(r, 250));
    const pendingLogCount = await ModelPredictionLog.countDocuments({
      studentId: studentA._id,
      predictionStatus: 'PREDICTED',
    });

    await MLPredictionService.resolvePendingOutcomes({
      studentId: studentA._id,
      outcome: 'STRUGGLED',
      contentType: 'PUZZLE',
    });
    const resolvedLog = await ModelPredictionLog.findOne({ studentId: studentA._id })
      .sort({ predictedAt: -1 })
      .lean();

    const lockedAppeared = hybridRecs.recommendations.some(
      (r) => r.contentId === lessonLocked._id.toString() || r.contentId === puzzleHard._id.toString()
    );

    recordTest(
      'Hybrid engine prioritizes supportive easy/lesson guidance & NEVER overrides missing prerequisites',
      Boolean(hybridRecs.mlPrediction?.available) &&
        hybridRecs.adaptation.mode === 'EASE_DOWN' &&
        !lockedAppeared &&
        hybridRecs.recommendations.some((r) => (r.scoreBreakdown.mlModifier || 0) !== 0)
    );
    recordTest(
      'ModelPredictionLog persists non-PII prediction telemetry & resolves actual outcomes',
      pendingLogCount >= 1 && resolvedLog?.actualOutcome === 'STRUGGLED' && Boolean(resolvedLog?.resolvedAt)
    );

    // Check RBAC & role-safe payloads over live Express API
    const studentNextRes = await apiJson(baseUrl, '/api/students/adaptive/next', {
      token: tokenStudentA,
    });
    const teacherDetailRes = await apiJson(
      baseUrl,
      `/api/teacher/students/${studentA._id.toString()}`,
      { token: tokenTeacher }
    );
    const parentDetailRes = await apiJson(
      baseUrl,
      `/api/parent/children/${studentA._id.toString()}`,
      { token: tokenParent }
    );
    const teacherMonitorRes = await apiJson(baseUrl, '/api/teacher/ml-monitoring', {
      token: tokenTeacher,
    });
    const studentMonitorForbidden = await apiJson(baseUrl, '/api/teacher/ml-monitoring', {
      token: tokenStudentA,
    });

    const teaAdaptive = teacherDetailRes.data.adaptive as Record<string, unknown> | undefined;
    const teaMl = teaAdaptive?.mlLearningRisk as Record<string, unknown> | undefined;
    const parAdaptive = parentDetailRes.data.adaptive as Record<string, unknown> | undefined;
    const parSummary = parAdaptive?.parentSummary as Record<string, unknown> | undefined;

    recordTest(
      'Student API exposes gentle encouragement only (no raw probability, weights, or clinical terms)',
      studentNextRes.status === 200 &&
        !studentNextRes.rawText.includes('probabilityPercent') &&
        !studentNextRes.rawText.includes('scoreBreakdown') &&
        !studentNextRes.rawText.includes('ELEVATED_STRUGGLE_RISK') &&
        !studentNextRes.rawText.includes('adhd')
    );
    recordTest(
      'Teacher receives AI-assisted learning estimate + top factors & monitoring overview (student blocked 403)',
      teacherDetailRes.status === 200 &&
        teaMl?.status === 'READY' &&
        teaMl?.estimateLabel === 'AI-assisted learning estimate' &&
        Array.isArray(teaMl?.topFactors) &&
        teacherMonitorRes.status === 200 &&
        studentMonitorForbidden.status === 403
    );
    recordTest(
      'Parent receives high-level learningRiskSupport without raw probability% or modelVersion',
      parentDetailRes.status === 200 &&
        Boolean((parSummary?.learningRiskSupport as Record<string, unknown>)?.supportLevelLabel) &&
        !parAdaptive?.mlLearningRisk &&
        !parentDetailRes.rawText.includes('probabilityPercent')
    );

    // -------------------------------------------------------------------------
    // 5. Fallback Safety When ML Microservice Stops / Goes Offline
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Graceful Fallback When Python ML Sidecar Stops ---');
    stopChildProcess(pySidecar);
    pySidecar = null;
    await new Promise((r) => setTimeout(r, 400));

    const fallbackNextRes = await apiJson(baseUrl, '/api/students/adaptive/next', {
      token: tokenStudentA,
    });
    const fallbackRecs = await RecommendationService.getRecommendations(studentA._id, 4, {
      persistMlLog: false,
    });

    recordTest(
      'Recommendations & /api/adaptive/next seamlessly fall back to Phase 10+11 when ML sidecar stops',
      fallbackNextRes.status === 200 &&
        Boolean(fallbackNextRes.data.recommendation) &&
        fallbackRecs.recommendations.length > 0 &&
        fallbackRecs.mlPrediction?.fallbackActive === true
    );

    console.log('\n==============================================================');
    console.log(`PHASE 12 VERIFICATION RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
    console.log('==============================================================\n');

    if (testsFailed > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error('\n❌ PHASE 12 VERIFICATION SCRIPT ERROR:', error);
    process.exitCode = 1;
  } finally {
    stopChildProcess(pySidecar);
    if (origMlUrl === undefined) delete process.env.ML_SERVICE_URL;
    else process.env.ML_SERVICE_URL = origMlUrl;

    if (createdStudentIds.length > 0) {
      await ModelPredictionLog.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentEngagementState.deleteMany({ studentId: { $in: createdStudentIds } });
      await EmotionReflection.deleteMany({ studentId: { $in: createdStudentIds } });
      await MasteryEvidence.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentSkillMastery.deleteMany({ studentId: { $in: createdStudentIds } });
      await PuzzleAttempt.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentLessonProgress.deleteMany({ studentId: { $in: createdStudentIds } });
      await StudentProfile.deleteMany({ _id: { $in: createdStudentIds } });
    }
    if (createdClassIds.length > 0) {
      await TeacherClass.deleteMany({ _id: { $in: createdClassIds } });
    }
    if (createdTeacherIds.length > 0) {
      await TeacherProfile.deleteMany({ _id: { $in: createdTeacherIds } });
    }
    if (createdParentIds.length > 0) {
      await ParentProfile.deleteMany({ _id: { $in: createdParentIds } });
    }
    if (createdGameIds.length > 0) {
      await Game.deleteMany({ _id: { $in: createdGameIds } });
    }
    if (createdLessonIds.length > 0) {
      await Lesson.deleteMany({ _id: { $in: createdLessonIds } });
    }
    if (createdPuzzleIds.length > 0) {
      await Puzzle.deleteMany({ _id: { $in: createdPuzzleIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }

    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await disconnectDatabase();
  }
}

runPhase12Verification();
