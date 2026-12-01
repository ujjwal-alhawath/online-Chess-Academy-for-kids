import http from 'http';
import { AddressInfo } from 'net';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config } from '../config/env';
import {
  EmotionReflection,
  Game,
  Lesson,
  MasteryEvidence,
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
import {
  BEHAVIOR_HALF_LIFE_HOURS,
  computeTemporalDecay,
  EngagementProvider,
  MAX_BEHAVIOR_WINDOW_HOURS,
  RuleBasedEngagementProvider,
} from '../services/engagement.provider';
import { EngagementService } from '../services/engagement.service';
import { MasteryService } from '../services/mastery.service';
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
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: Record<string, unknown>; rawText: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Cookie = `${config.cookieName}=${options.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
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

async function runPhase11Verification() {
  console.log('\n=== KIDS CHESS HERO: PHASE 11 EMOTION & ENGAGEMENT INTELLIGENCE VERIFICATION ===\n');

  let server: http.Server | null = null;
  let baseUrl = '';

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

    server = httpServer.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    console.log(`[Test Server] Listening on 127.0.0.1:${addr.port}\n`);

    const ts = Date.now();

    const [
      studentAUser,
      studentBUser,
      studentCUser,
      teacherAUser,
      teacherBUser,
      parentAUser,
      parentBUser,
    ] = await Promise.all([
      User.create({ username: `p11_stu_a_${ts}`, passwordHash: 'h', role: 'STUDENT' }),
      User.create({ username: `p11_stu_b_${ts}`, passwordHash: 'h', role: 'STUDENT' }),
      User.create({ username: `p11_stu_c_${ts}`, passwordHash: 'h', role: 'STUDENT' }),
      User.create({
        username: `p11_tea_a_${ts}`,
        email: `p11_tea_a_${ts}@example.test`,
        passwordHash: 'h',
        role: 'TEACHER',
      }),
      User.create({
        username: `p11_tea_b_${ts}`,
        email: `p11_tea_b_${ts}@example.test`,
        passwordHash: 'h',
        role: 'TEACHER',
      }),
      User.create({
        username: `p11_par_a_${ts}`,
        email: `p11_par_a_${ts}@example.test`,
        passwordHash: 'h',
        role: 'PARENT',
      }),
      User.create({
        username: `p11_par_b_${ts}`,
        email: `p11_par_b_${ts}@example.test`,
        passwordHash: 'h',
        role: 'PARENT',
      }),
    ]);

    createdUserIds.push(
      studentAUser._id.toString(),
      studentBUser._id.toString(),
      studentCUser._id.toString(),
      teacherAUser._id.toString(),
      teacherBUser._id.toString(),
      parentAUser._id.toString(),
      parentBUser._id.toString()
    );

    const codeA = generateParentLinkCode();
    const [studentA, studentB, studentC, teacherA, teacherB, parentA, parentB] =
      await Promise.all([
        StudentProfile.create({
          userId: studentAUser._id,
          displayName: 'P11 Alice',
          xp: 120,
          level: 2,
          chessRating: 850,
          parentLinkCode: codeA,
          parentUserId: parentAUser._id,
        }),
        StudentProfile.create({
          userId: studentBUser._id,
          displayName: 'P11 Bob',
          xp: 200,
          level: 2,
          chessRating: 950,
          parentLinkCode: generateParentLinkCode(),
        }),
        StudentProfile.create({
          userId: studentCUser._id,
          displayName: 'P11 Charlie',
          xp: 150,
          level: 2,
          chessRating: 900,
          parentLinkCode: generateParentLinkCode(),
        }),
        TeacherProfile.create({ userId: teacherAUser._id, displayName: 'Coach P11 A' }),
        TeacherProfile.create({ userId: teacherBUser._id, displayName: 'Coach P11 B' }),
        ParentProfile.create({ userId: parentAUser._id, displayName: 'Parent P11 A' }),
        ParentProfile.create({ userId: parentBUser._id, displayName: 'Parent P11 B' }),
      ]);

    parentA.linkedStudentIds.push(studentA._id);
    await parentA.save();

    createdStudentIds.push(
      studentA._id.toString(),
      studentB._id.toString(),
      studentC._id.toString()
    );
    createdTeacherIds.push(teacherA._id.toString(), teacherB._id.toString());
    createdParentIds.push(parentA._id.toString(), parentB._id.toString());

    const classA = await TeacherClass.create({
      teacherId: teacherA._id,
      name: `P11 Class ${ts}`,
      joinCode: `P11${String(ts).slice(-5)}`,
      studentIds: [studentA._id],
      isActive: true,
    });
    createdClassIds.push(classA._id.toString());

    // Content setup
    const [forkLesson, pinLesson] = await Promise.all([
      Lesson.create({
        title: `P11 Guided Fork Review ${ts}`,
        slug: `p11-fork-review-${ts}`,
        description: 'Supportive worked examples of forks',
        category: 'TACTICS',
        difficulty: 'BEGINNER',
        order: 1,
        skills: ['FORK'],
        content: [{ stepNumber: 1, type: 'TEXT', text: 'Look carefully at all targets.' }],
        xpReward: 30,
        isPublished: true,
      }),
      Lesson.create({
        title: `P11 Endgame Strategy ${ts}`,
        slug: `p11-endgame-${ts}`,
        description: 'Fresh topic rotation endgame lesson',
        category: 'ENDGAMES',
        difficulty: 'BEGINNER',
        order: 2,
        skills: ['ENDGAME'],
        content: [{ stepNumber: 1, type: 'TEXT', text: 'Activate your King.' }],
        xpReward: 35,
        isPublished: true,
      }),
    ]);
    createdLessonIds.push(forkLesson._id.toString(), pinLesson._id.toString());

    const [easyForkPuzzle, hardForkPuzzle, advForkPuzzle, hardPinPuzzle] = await Promise.all([
      Puzzle.create({
        title: `P11 Gentle Fork Puzzle ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'FORK',
        difficulty: 550,
        skills: ['FORK'],
        hint: 'Double attack King & Queen',
        xpReward: 20,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P11 Complex Fork Puzzle ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'FORK',
        difficulty: 1150,
        skills: ['FORK'],
        hint: 'Deep tactical calculation',
        xpReward: 35,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P11 Advanced Deep Fork ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'DOUBLE_ATTACK',
        difficulty: 1200,
        skills: ['ADVANCED_FORK'],
        prerequisites: ['FORK'],
        hint: 'Prerequisite-locked until FORK >= 55',
        xpReward: 40,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P11 Challenging Pin Puzzle ${ts}`,
        fen: 'r1b1k2r/pppp1ppp/8/8/1B1q4/8/PPP2PPP/R2QKB1R w KQkq - 0 1',
        solutionMoves: ['Bc3'],
        theme: 'PIN',
        difficulty: 950,
        skills: ['PIN'],
        hint: 'Pin along diagonal',
        xpReward: 30,
        isPublished: true,
      }),
    ]);
    createdPuzzleIds.push(
      easyForkPuzzle._id.toString(),
      hardForkPuzzle._id.toString(),
      advForkPuzzle._id.toString(),
      hardPinPuzzle._id.toString()
    );

    const tokenStudentA = generateToken({ userId: studentAUser._id.toString(), role: 'STUDENT' });
    const tokenStudentB = generateToken({ userId: studentBUser._id.toString(), role: 'STUDENT' });
    const tokenTeacherA = generateToken({ userId: teacherAUser._id.toString(), role: 'TEACHER' });
    const tokenTeacherB = generateToken({ userId: teacherBUser._id.toString(), role: 'TEACHER' });
    const tokenParentA = generateToken({ userId: parentAUser._id.toString(), role: 'PARENT' });
    const tokenParentB = generateToken({ userId: parentBUser._id.toString(), role: 'PARENT' });

    // =========================================================================
    // 1. VOLUNTARY REFLECTION & VALIDATION
    // =========================================================================
    console.log('[1/6] Voluntary Reflection, Non-Punitive Rules & Validation...');
    const invalidMoodRes = await apiJson(baseUrl, '/api/students/engagement/reflection', {
      method: 'POST',
      token: tokenStudentA,
      body: { mood: 'CLINICAL_DEPRESSION' },
    });
    const injectConfRes = await apiJson(baseUrl, '/api/students/engagement/reflection', {
      method: 'POST',
      token: tokenStudentA,
      body: { mood: 'CONFIDENT', confidence: 0.99, state: 'CONFIDENT' },
    });
    recordTest(
      'Invalid reflection mood & arbitrary confidence/state injection rejected (400)',
      invalidMoodRes.status === 400 && injectConfRes.status === 400
    );

    const negReflectionRes = await apiJson(baseUrl, '/api/students/engagement/reflection', {
      method: 'POST',
      token: tokenStudentA,
      body: {
        mood: 'FRUSTRATED',
        activityType: 'PUZZLE',
        puzzleId: easyForkPuzzle._id.toString(),
        nextGoal: 'Take a deep breath and retry',
      },
    });
    const dupReflectionRes = await apiJson(baseUrl, '/api/students/engagement/reflection', {
      method: 'POST',
      token: tokenStudentA,
      body: {
        mood: 'FRUSTRATED',
        activityType: 'PUZZLE',
        puzzleId: easyForkPuzzle._id.toString(),
      },
    });
    const studentAAfterNeg = await StudentProfile.findById(studentA._id).lean();
    const negEng = negReflectionRes.data.engagement as Record<string, unknown> | undefined;

    recordTest(
      'Negative self-reflection recorded cleanly without penalizing student XP',
      negReflectionRes.status === 201 &&
        negEng?.state === 'FRUSTRATED' &&
        studentAAfterNeg?.xp === 120
    );
    recordTest(
      'Duplicate rapid identical reflection prevented cleanly without inflating evidence',
      dupReflectionRes.status === 200 && dupReflectionRes.data.duplicatePrevented === true
    );

    // Clear A's single reflection temporarily to also verify behavior WITHOUT reflection (optional!)
    // First confirm Student C with zero reflections still works cleanly with Phase 10 recommendations!
    const studentCRecs = await RecommendationService.getRecommendations(studentC._id, 5);
    recordTest(
      'Optional reflection: Adaptive engine works seamlessly when no reflection signals exist',
      studentCRecs.recommendations.length > 0 && studentCRecs.engagement.state === 'UNKNOWN'
    );

    // =========================================================================
    // 2. BEHAVIORAL SIGNALS & MULTI-SIGNAL CONFIDENCE
    // =========================================================================
    console.log('\n[2/6] Behavioral Signals, Multi-Signal Confidence & Conflicts...');
    // Single weak signal confidence is capped low (notice negReflectionRes above had 1 reflection -> <= 0.45)
    const singleSignalConf = Number(negEng?.confidence || 1);

    // Now add multi-puzzle failures with mistakes + hints for Student A (supporting STRUGGLING/FRUSTRATED)
    await PuzzleAttempt.create([
      {
        studentId: studentA._id,
        puzzleId: easyForkPuzzle._id,
        status: 'FAILED',
        solved: false,
        mistakes: 3,
        hintsUsed: 2,
      },
      {
        studentId: studentA._id,
        puzzleId: hardForkPuzzle._id,
        status: 'FAILED',
        solved: false,
        mistakes: 4,
        hintsUsed: 3,
      },
    ]);

    const multiSignalEst = await EngagementService.estimateCurrentEngagement(studentA._id);
    recordTest(
      'Multiple supporting behavioral & reflection signals yield higher confidence than single signal',
      singleSignalConf <= 0.45 &&
        multiSignalEst.confidence > singleSignalConf &&
        multiSignalEst.confidence >= 0.5 &&
        (multiSignalEst.state === 'FRUSTRATED' || multiSignalEst.state === 'STRUGGLING')
    );

    // Behavioral Disengaged signal for Student C via abandoned puzzles & abandoned game
    const oldStart = new Date(Date.now() - 40 * 60 * 1000);
    await Promise.all([
      PuzzleAttempt.create({
        studentId: studentC._id,
        puzzleId: easyForkPuzzle._id,
        status: 'IN_PROGRESS',
        solved: false,
        updatedAt: oldStart,
        createdAt: oldStart,
      }),
      PuzzleAttempt.create({
        studentId: studentC._id,
        puzzleId: hardPinPuzzle._id,
        status: 'ABANDONED',
        solved: false,
      }),
      Game.create({
        whitePlayerId: studentCUser._id,
        blackIsAI: true,
        gameMode: 'AI',
        result: 'BLACK_WON',
        terminationReason: 'ABANDONED',
        completedAt: new Date(),
      }).then((g) => createdGameIds.push(g._id.toString())),
    ]);
    const disengagedEst = await EngagementService.estimateCurrentEngagement(studentC._id);
    recordTest(
      'Abandoned puzzles & games trigger DISENGAGED signal',
      disengagedEst.state === 'DISENGAGED' && disengagedEst.confidence > 0.4
    );

    // Clean high-difficulty solves on Student B -> CONFIDENT, plus test conflicting signal drops confidence
    await Promise.all([
      MasteryService.applySkillEvidence({
        studentId: studentB._id,
        skillId: 'PIN',
        evidenceKey: `p11_b_pin_1_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `b1_${ts}`,
        rawDelta: 12,
        outcome: 'POSITIVE',
        difficulty: 1000,
        summary: 'Clean Pin solve',
      }),
      MasteryService.applySkillEvidence({
        studentId: studentB._id,
        skillId: 'PIN',
        evidenceKey: `p11_b_pin_2_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `b2_${ts}`,
        rawDelta: 12,
        outcome: 'POSITIVE',
        difficulty: 1050,
        summary: 'Clean Pin solve',
      }),
      PuzzleAttempt.create([
        {
          studentId: studentB._id,
          puzzleId: hardPinPuzzle._id,
          status: 'COMPLETED',
          solved: true,
          mistakes: 0,
          hintsUsed: 0,
          score: 100,
          completedAt: new Date(),
        },
        {
          studentId: studentB._id,
          puzzleId: hardForkPuzzle._id,
          status: 'COMPLETED',
          solved: true,
          mistakes: 0,
          hintsUsed: 0,
          score: 100,
          completedAt: new Date(),
        },
      ]),
      EmotionReflection.create({
        studentId: studentB._id,
        activityType: 'PUZZLE',
        mood: 'CONFIDENT',
        eventTag: 'GREAT_MOVE',
      }),
    ]);

    const unanimousConfident = await EngagementService.estimateCurrentEngagement(studentB._id);
    // Add conflicting FRUSTRATED signal to Student B and check confidence drops
    await EmotionReflection.create({
      studentId: studentB._id,
      activityType: 'PUZZLE',
      mood: 'FRUSTRATED',
      eventTag: 'MADE_MISTAKE',
    });
    const conflictedEst = await EngagementService.estimateCurrentEngagement(studentB._id, {
      persist: false,
    });
    recordTest(
      'Repeated clean higher-difficulty puzzles produce CONFIDENT & conflicting signal reduces confidence',
      unanimousConfident.state === 'CONFIDENT' &&
        conflictedEst.confidence < unanimousConfident.confidence
    );

    // =========================================================================
    // 3. TEMPORAL DECAY & EXPIRATION
    // =========================================================================
    console.log('\n[3/6] Temporal Decay & Stale Signal Expiry...');
    const now = new Date();
    const halfLifeAgo = new Date(now.getTime() - BEHAVIOR_HALF_LIFE_HOURS * 60 * 60 * 1000);
    const expiredAgo = new Date(now.getTime() - (MAX_BEHAVIOR_WINDOW_HOURS + 2) * 60 * 60 * 1000);

    const wFresh = computeTemporalDecay(now, now, BEHAVIOR_HALF_LIFE_HOURS, MAX_BEHAVIOR_WINDOW_HOURS);
    const wHalf = computeTemporalDecay(halfLifeAgo, now, BEHAVIOR_HALF_LIFE_HOURS, MAX_BEHAVIOR_WINDOW_HOURS);
    const wExpired = computeTemporalDecay(expiredAgo, now, BEHAVIOR_HALF_LIFE_HOURS, MAX_BEHAVIOR_WINDOW_HOURS);

    // Future check (+30h from now) -> Student A's signals are all expired -> ignored cleanly!
    const futureNow = new Date(now.getTime() + 30 * 60 * 60 * 1000);
    const expiredEst = await EngagementService.estimateCurrentEngagement(studentA._id, {
      now: futureNow,
      persist: false,
    });

    recordTest(
      'Temporal decay halves at H=6h and expires signals to 0 after validity window',
      wFresh === 1 &&
        Math.abs(wHalf - 0.5) < 0.01 &&
        wExpired === 0 &&
        expiredEst.confidence === 0 &&
        (expiredEst.state === 'NEUTRAL' || expiredEst.state === 'UNKNOWN')
    );

    // =========================================================================
    // 4. ADAPTIVE ENGINE INTEGRATION & PREREQUISITE NON-OVERRIDE RULE
    // =========================================================================
    console.log('\n[4/6] Adaptive Integration & Prerequisite Priority Enforcement...');
    // Lower Student A FORK mastery below PREREQUISITE threshold (55)
    await MasteryService.applySkillEvidence({
      studentId: studentA._id,
      skillId: 'FORK',
      evidenceKey: `p11_a_fork_drop_${ts}`,
      sourceType: 'PUZZLE_ATTEMPT',
      sourceId: `a_drop_${ts}`,
      rawDelta: -14,
      outcome: 'NEGATIVE',
      mistakes: 3,
      hintsUsed: 2,
      summary: 'Fork struggle',
    });

    const aRecs = await RecommendationService.getRecommendations(studentA._id, 15);
    const aRecIds = aRecs.recommendations.map((r) => r.contentId);
    const aAdvLocked = !aRecIds.includes(advForkPuzzle._id.toString());
    const easyForkRank = aRecIds.indexOf(easyForkPuzzle._id.toString());
    const hardForkRank = aRecIds.indexOf(hardForkPuzzle._id.toString());

    recordTest(
      'STRUGGLING/FRUSTRATED triggers EASE_DOWN & ranks supportive reinforcement above complex tasks',
      aRecs.adaptation.mode === 'EASE_DOWN' &&
        (easyForkRank === -1 || hardForkRank === -1 || easyForkRank < hardForkRank)
    );

    // Even if Student A submits a CONFIDENT mood, weak FORK mastery STILL blocks ADVANCED_FORK!
    await EmotionReflection.create({
      studentId: studentA._id,
      activityType: 'GENERAL',
      mood: 'CONFIDENT',
      eventTag: 'GREAT_MOVE',
    });
    const aAfterConfidentRecs = await RecommendationService.getRecommendations(studentA._id, 15);
    const stillBlocksAdv = !aAfterConfidentRecs.recommendations.some(
      (r) => r.contentId === advForkPuzzle._id.toString()
    );
    recordTest(
      'Engagement never overrides skill mastery or prerequisite locks (ADVANCED_FORK still blocked)',
      aAdvLocked && stillBlocksAdv
    );

    // DISENGAGED rotates activity: Student C last practiced FORK puzzles -> ENDGAME/other skills get varied boost
    await MasteryService.applySkillEvidence({
      studentId: studentC._id,
      skillId: 'FORK',
      evidenceKey: `p11_c_fork_${ts}`,
      sourceType: 'PUZZLE_ATTEMPT',
      sourceId: `c_fork_${ts}`,
      rawDelta: 6,
      outcome: 'POSITIVE',
      summary: 'Recent fork puzzle',
    });
    const cRecs = await RecommendationService.getRecommendations(studentC._id, 10);
    const rotatedToNonFork =
      cRecs.recommendations.some((r) => r.skill !== 'FORK') &&
      cRecs.engagement.state === 'DISENGAGED';
    recordTest(
      'DISENGAGED state surfaces varied topics/formats rather than repeating identical skill drills',
      rotatedToNonFork
    );

    // Provider extensibility & fallback resilience test
    const originalProvider = EngagementService.getProvider();
    const failingMockProvider: EngagementProvider = {
      providerName: 'FailingMockProvider',
      async predict() {
        throw new Error('Simulated ML provider offline');
      },
    };
    EngagementService.setProvider(failingMockProvider);
    let fallbackRecsOk = false;
    try {
      const fallbackRecs = await RecommendationService.getRecommendations(studentC._id, 3);
      fallbackRecsOk =
        fallbackRecs.recommendations.length > 0 && fallbackRecs.engagement.state === 'UNKNOWN';
    } finally {
      EngagementService.setProvider(originalProvider);
      if (!(originalProvider instanceof RuleBasedEngagementProvider)) {
        EngagementService.setProvider(new RuleBasedEngagementProvider());
      }
    }
    recordTest(
      'EngagementProvider fallback resilience: Phase 10 adaptive recommendations keep working if provider fails',
      fallbackRecsOk
    );

    // =========================================================================
    // 5. STUDENT ENDPOINTS & ENGAGEMENT HISTORY
    // =========================================================================
    console.log('\n[5/6] Student Engagement APIs, Privacy & History...');
    const [curA, histA, nextA, curB] = await Promise.all([
      apiJson(baseUrl, '/api/students/engagement/current', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/engagement/history', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/adaptive/next', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/engagement/current', { token: tokenStudentB }),
    ]);

    const nextEngagement = nextA.data.engagement as Record<string, unknown> | undefined;
    recordTest(
      'Student /engagement/current, /history & /adaptive/next return clean non-clinical signals without raw media or confidence internals on /next',
      curA.status === 200 &&
        histA.status === 200 &&
        Array.isArray(histA.data.history) &&
        nextA.status === 200 &&
        Boolean(nextEngagement) &&
        !('confidence' in (nextEngagement || {})) &&
        !curB.rawText.includes(studentA._id.toString())
    );

    // =========================================================================
    // 6. ROLE SECURITY & AUTHORIZATION (STUDENT / TEACHER / PARENT)
    // =========================================================================
    console.log('\n[6/6] Authorization, IDOR & Privacy Controls...');
    const [unauthEng, teaCallsEng, parCallsEng, teaAGetA, teaBGetA, parAGetA, parBGetA] =
      await Promise.all([
        apiJson(baseUrl, '/api/students/engagement/current'),
        apiJson(baseUrl, '/api/students/engagement/current', { token: tokenTeacherA }),
        apiJson(baseUrl, '/api/students/engagement/history', { token: tokenParentA }),
        apiJson(baseUrl, `/api/teacher/students/${studentA._id.toString()}`, {
          token: tokenTeacherA,
        }),
        apiJson(baseUrl, `/api/teacher/students/${studentA._id.toString()}`, {
          token: tokenTeacherB,
        }),
        apiJson(baseUrl, `/api/parent/children/${studentA._id.toString()}`, {
          token: tokenParentA,
        }),
        apiJson(baseUrl, `/api/parent/children/${studentA._id.toString()}`, {
          token: tokenParentB,
        }),
      ]);

    const teacherAdaptive = teaAGetA.data.adaptive as Record<string, unknown> | undefined;
    const teacherEngagement = teacherAdaptive?.engagement as Record<string, unknown> | undefined;
    const parentAdaptive = parAGetA.data.adaptive as Record<string, unknown> | undefined;
    const parentSummary = parentAdaptive?.parentSummary as Record<string, unknown> | undefined;

    recordTest(
      'Engagement endpoints reject unauthenticated (401) & non-student access (403)',
      unauthEng.status === 401 && teaCallsEng.status === 403 && parCallsEng.status === 403
    );
    recordTest(
      'Teacher A sees non-clinical student engagement insights; Teacher B blocked (403)',
      teaAGetA.status === 200 &&
        Boolean(teacherEngagement?.state) &&
        Boolean(teacherEngagement?.suggestedResponse) &&
        String(teacherEngagement?.disclaimer || '').includes('not a medical') &&
        teaBGetA.status === 403
    );
    recordTest(
      'Parent A sees high-level learningSignalLabel & recommendedSupport without raw logs/PII; Parent B blocked (403)',
      parAGetA.status === 200 &&
        Boolean(parentSummary?.learningSignalLabel) &&
        Boolean(parentSummary?.recommendedSupport) &&
        !parAGetA.rawText.includes(codeA) &&
        !parAGetA.rawText.includes('passwordHash') &&
        parBGetA.status === 403
    );

    console.log('\n==============================================================');
    console.log(`PHASE 11 VERIFICATION RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
    console.log('==============================================================\n');

    if (testsFailed > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error('\n❌ PHASE 11 VERIFICATION SCRIPT ERROR:', error);
    process.exitCode = 1;
  } finally {
    if (createdStudentIds.length > 0) {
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

runPhase11Verification();
