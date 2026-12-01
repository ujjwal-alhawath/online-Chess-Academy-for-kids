import http from 'http';
import { AddressInfo } from 'net';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config } from '../config/env';
import { SKILL_IDS, SkillId } from '../config/skills';
import {
  Lesson,
  MasteryEvidence,
  ParentProfile,
  Puzzle,
  PuzzleAttempt,
  StudentLessonProgress,
  StudentProfile,
  StudentSkillMastery,
  TeacherClass,
  TeacherProfile,
  User,
} from '../models';
import { httpServer } from '../server';
import { LessonService } from '../services/lesson.service';
import {
  computePuzzleDelta,
  INITIAL_MASTERY_PRIOR,
  MasteryService,
} from '../services/mastery.service';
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

async function runPhase10Verification() {
  console.log('\n=== KIDS CHESS ACADEMY: PHASE 10 ADAPTIVE LEARNING & PERSONALIZATION VERIFICATION ===\n');

  let server: http.Server | null = null;
  let baseUrl = '';

  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdTeacherIds: string[] = [];
  const createdParentIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdLessonIds: string[] = [];
  const createdPuzzleIds: string[] = [];

  try {
    await connectDatabase();

    server = httpServer.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    console.log(`[Test Server] Listening on 127.0.0.1:${addr.port}\n`);

    const ts = Date.now();

    // Create test actors
    const [studentAUser, studentBUser, teacherAUser, teacherBUser, parentAUser, parentBUser] =
      await Promise.all([
        User.create({
          username: `p10_stu_a_${ts}`,
          passwordHash: 'hash_p10',
          role: 'STUDENT',
        }),
        User.create({
          username: `p10_stu_b_${ts}`,
          passwordHash: 'hash_p10',
          role: 'STUDENT',
        }),
        User.create({
          username: `p10_tea_a_${ts}`,
          email: `p10_tea_a_${ts}@example.test`,
          passwordHash: 'hash_p10',
          role: 'TEACHER',
        }),
        User.create({
          username: `p10_tea_b_${ts}`,
          email: `p10_tea_b_${ts}@example.test`,
          passwordHash: 'hash_p10',
          role: 'TEACHER',
        }),
        User.create({
          username: `p10_par_a_${ts}`,
          email: `p10_par_a_${ts}@example.test`,
          passwordHash: 'hash_p10',
          role: 'PARENT',
        }),
        User.create({
          username: `p10_par_b_${ts}`,
          email: `p10_par_b_${ts}@example.test`,
          passwordHash: 'hash_p10',
          role: 'PARENT',
        }),
      ]);

    createdUserIds.push(
      studentAUser._id.toString(),
      studentBUser._id.toString(),
      teacherAUser._id.toString(),
      teacherBUser._id.toString(),
      parentAUser._id.toString(),
      parentBUser._id.toString()
    );

    const codeA = generateParentLinkCode();
    const codeB = generateParentLinkCode();

    const [studentA, studentB, teacherA, teacherB, parentA, parentB] = await Promise.all([
      StudentProfile.create({
        userId: studentAUser._id,
        displayName: 'Adaptive Alice',
        chessRating: 750,
        parentLinkCode: codeA,
        parentUserId: parentAUser._id,
      }),
      StudentProfile.create({
        userId: studentBUser._id,
        displayName: 'Steady Bob',
        chessRating: 950,
        parentLinkCode: codeB,
      }),
      TeacherProfile.create({ userId: teacherAUser._id, displayName: 'Coach Alpha' }),
      TeacherProfile.create({ userId: teacherBUser._id, displayName: 'Coach Beta' }),
      ParentProfile.create({
        userId: parentAUser._id,
        displayName: 'Parent Alpha',
      }),
      ParentProfile.create({
        userId: parentBUser._id,
        displayName: 'Parent Beta',
      }),
    ]);

    parentA.linkedStudentIds.push(studentA._id);
    await parentA.save();

    createdStudentIds.push(studentA._id.toString(), studentB._id.toString());
    createdTeacherIds.push(teacherA._id.toString(), teacherB._id.toString());
    createdParentIds.push(parentA._id.toString(), parentB._id.toString());

    const classA = await TeacherClass.create({
      teacherId: teacherA._id,
      name: `P10 Alpha Class ${ts}`,
      joinCode: `P10${String(ts).slice(-5)}`,
      studentIds: [studentA._id],
      isActive: true,
    });
    createdClassIds.push(classA._id.toString());

    // Create dedicated test Lessons & Puzzles to verify prerequisites, difficulty, unpublished & completion filtering
    const [forkLesson, mateLesson] = await Promise.all([
      Lesson.create({
        title: `P10 Fork Foundations ${ts}`,
        slug: `p10-fork-foundations-${ts}`,
        description: 'Learn basic double attacks cleanly',
        category: 'TACTICS',
        difficulty: 'BEGINNER',
        order: 1,
        skills: ['FORK'],
        prerequisites: [],
        content: [{ stepNumber: 1, type: 'TEXT', text: 'Find two targets at once!' }],
        xpReward: 40,
        isPublished: true,
      }),
      Lesson.create({
        title: `P10 Endgame Conversion ${ts}`,
        slug: `p10-endgame-${ts}`,
        description: 'Convert extra material calmly',
        category: 'ENDGAMES',
        difficulty: 'INTERMEDIATE',
        order: 2,
        skills: ['ENDGAME'],
        prerequisites: ['CHECKMATE'],
        content: [{ stepNumber: 1, type: 'TEXT', text: 'Activate the King!' }],
        xpReward: 50,
        isPublished: true,
      }),
    ]);
    createdLessonIds.push(forkLesson._id.toString(), mateLesson._id.toString());

    const [
      easyForkPuzzle,
      hardForkPuzzle,
      advForkPuzzle,
      draftForkPuzzle,
      loopedForkPuzzle,
      matePuzzle,
    ] = await Promise.all([
      Puzzle.create({
        title: `P10 Easy Fork ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'FORK',
        difficulty: 550,
        skills: ['FORK'],
        hint: 'Check King and attack Queen',
        xpReward: 20,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P10 Tough Fork ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'FORK',
        difficulty: 1200,
        skills: ['FORK'],
        hint: 'Deep knight strike',
        xpReward: 35,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P10 Advanced Deep Fork ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'DOUBLE_ATTACK',
        difficulty: 1250,
        skills: ['ADVANCED_FORK'],
        prerequisites: ['FORK'],
        hint: 'Requires basic Fork mastery first',
        xpReward: 40,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P10 Unpublished Draft Fork ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'FORK',
        difficulty: 600,
        skills: ['FORK'],
        hint: 'Draft only',
        xpReward: 20,
        isPublished: false,
      }),
      Puzzle.create({
        title: `P10 Frustrating Fork ${ts}`,
        fen: 'r1b1kb1r/ppq2ppp/2n5/3Np3/8/5N2/PPP2PPP/R1BQKB1R w KQkq - 0 1',
        solutionMoves: ['Nxc7+'],
        theme: 'FORK',
        difficulty: 620,
        skills: ['FORK'],
        hint: 'Attempted too many times recently',
        xpReward: 20,
        isPublished: true,
      }),
      Puzzle.create({
        title: `P10 Easy Checkmate ${ts}`,
        fen: '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1',
        solutionMoves: ['Rd8#'],
        theme: 'CHECKMATE',
        difficulty: 520,
        skills: ['CHECKMATE'],
        hint: 'Back rank mate',
        xpReward: 20,
        isPublished: true,
      }),
    ]);

    createdPuzzleIds.push(
      easyForkPuzzle._id.toString(),
      hardForkPuzzle._id.toString(),
      advForkPuzzle._id.toString(),
      draftForkPuzzle._id.toString(),
      loopedForkPuzzle._id.toString(),
      matePuzzle._id.toString()
    );

    const tokenStudentA = generateToken({ userId: studentAUser._id.toString(), role: 'STUDENT' });
    const tokenStudentB = generateToken({ userId: studentBUser._id.toString(), role: 'STUDENT' });
    const tokenTeacherA = generateToken({ userId: teacherAUser._id.toString(), role: 'TEACHER' });
    const tokenTeacherB = generateToken({ userId: teacherBUser._id.toString(), role: 'TEACHER' });
    const tokenParentA = generateToken({ userId: parentAUser._id.toString(), role: 'PARENT' });
    const tokenParentB = generateToken({ userId: parentBUser._id.toString(), role: 'PARENT' });

    // =========================================================================
    // 1. PURE MASTERY FORMULA & INITIAL PRIOR CHECKS
    // =========================================================================
    console.log('[1/5] Deterministic Mastery Formula, Validation & Idempotency...');
    const initialProfile = await MasteryService.getStudentMasteryProfile(studentA._id, {
      skipBackfill: true,
    });
    const initialFork = initialProfile.find((s) => s.skillId === 'FORK');
    recordTest(
      'Initial unassessed skill mastery starts at prior 50 with confidence 0',
      initialProfile.length === SKILL_IDS.length &&
        initialFork?.masteryScore === INITIAL_MASTERY_PRIOR &&
        initialFork?.confidence === 0 &&
        initialFork?.evidenceCount === 0
    );

    const hardCleanDelta = computePuzzleDelta({
      solved: true,
      difficulty: 1400,
      mistakes: 0,
      hintsUsed: 0,
      attemptsCount: 1,
    });
    const easyHintedDelta = computePuzzleDelta({
      solved: true,
      difficulty: 500,
      mistakes: 2,
      hintsUsed: 2,
      attemptsCount: 2,
    });
    const failDelta = computePuzzleDelta({
      solved: false,
      difficulty: 600,
      mistakes: 2,
      hintsUsed: 1,
      attemptsCount: 1,
    });
    recordTest(
      'Difficult clean puzzle yields stronger positive delta than hinted/mistake easy puzzle; failures drop mastery',
      hardCleanDelta.rawDelta > easyHintedDelta.rawDelta &&
        hardCleanDelta.rawDelta >= 10 &&
        failDelta.rawDelta < 0
    );

    // Invalid student / invalid skill checks
    let invalidStudentCaught = false;
    try {
      await MasteryService.applySkillEvidence({
        studentId: new Types.ObjectId().toString(),
        skillId: 'FORK',
        evidenceKey: `BAD_STU:${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: 'bad',
        rawDelta: 5,
        outcome: 'POSITIVE',
        summary: 'invalid student',
      });
    } catch {
      invalidStudentCaught = true;
    }

    let invalidSkillCaught = false;
    try {
      await MasteryService.applySkillEvidence({
        studentId: studentA._id,
        skillId: 'NON_EXISTENT_SKILL' as SkillId,
        evidenceKey: `BAD_SKILL:${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: 'bad',
        rawDelta: 5,
        outcome: 'POSITIVE',
        summary: 'invalid skill',
      });
    } catch {
      invalidSkillCaught = true;
    }
    recordTest(
      'Invalid student profile & invalid skill identifier rejected cleanly',
      invalidStudentCaught && invalidSkillCaught
    );

    // Record puzzle failures on FORK & solves on CHECKMATE + game & tournament + lesson
    const failAttempt1 = await PuzzleAttempt.create({
      studentId: studentA._id,
      puzzleId: easyForkPuzzle._id,
      status: 'FAILED',
      solved: false,
      mistakes: 2,
      hintsUsed: 1,
      attemptsCount: 1,
    });
    const failAttempt2 = await PuzzleAttempt.create({
      studentId: studentA._id,
      puzzleId: easyForkPuzzle._id,
      status: 'FAILED',
      solved: false,
      mistakes: 3,
      hintsUsed: 2,
      attemptsCount: 2,
    });
    const mateSolveAttempt = await PuzzleAttempt.create({
      studentId: studentA._id,
      puzzleId: matePuzzle._id,
      status: 'COMPLETED',
      solved: true,
      mistakes: 0,
      hintsUsed: 0,
      attemptsCount: 1,
      score: 100,
      completedAt: new Date(),
    });

    const firstFailRes = await MasteryService.recordPuzzleAttempt({
      studentId: studentA._id,
      attemptId: failAttempt1._id.toString(),
      puzzleId: easyForkPuzzle._id.toString(),
      solved: false,
      difficulty: 550,
      theme: 'FORK',
      skills: ['FORK'],
      title: easyForkPuzzle.title,
      mistakes: 2,
      hintsUsed: 1,
      attemptsCount: 1,
    });
    const duplicateFailRes = await MasteryService.recordPuzzleAttempt({
      studentId: studentA._id,
      attemptId: failAttempt1._id.toString(),
      puzzleId: easyForkPuzzle._id.toString(),
      solved: false,
      difficulty: 550,
      theme: 'FORK',
      skills: ['FORK'],
      title: easyForkPuzzle.title,
      mistakes: 2,
      hintsUsed: 1,
      attemptsCount: 1,
    });

    await MasteryService.recordPuzzleAttempt({
      studentId: studentA._id,
      attemptId: failAttempt2._id.toString(),
      puzzleId: easyForkPuzzle._id.toString(),
      solved: false,
      difficulty: 550,
      theme: 'FORK',
      skills: ['FORK'],
      title: easyForkPuzzle.title,
      mistakes: 3,
      hintsUsed: 2,
      attemptsCount: 2,
    });
    await MasteryService.recordPuzzleAttempt({
      studentId: studentA._id,
      attemptId: mateSolveAttempt._id.toString(),
      puzzleId: matePuzzle._id.toString(),
      solved: true,
      difficulty: 1100,
      theme: 'CHECKMATE',
      skills: ['CHECKMATE'],
      title: matePuzzle.title,
      mistakes: 0,
      hintsUsed: 0,
      attemptsCount: 1,
    });

    // Lesson hook + idempotency
    await LessonService.completeLesson(mateLesson._id.toString(), studentAUser._id.toString());
    const afterFirstLesson = await StudentSkillMastery.findOne({
      studentId: studentA._id,
      skillId: 'ENDGAME',
    }).lean();
    await LessonService.completeLesson(mateLesson._id.toString(), studentAUser._id.toString());
    const afterSecondLesson = await StudentSkillMastery.findOne({
      studentId: studentA._id,
      skillId: 'ENDGAME',
    }).lean();

    // Game & Tournament mastery + idempotency
    const gameEv1 = await MasteryService.recordGameOutcome({
      studentId: studentA._id,
      gameId: `game_${ts}`,
      outcome: 'WIN',
      terminationReason: 'CHECKMATE',
      moveCount: 28,
      gameMode: 'MULTIPLAYER',
    });
    const gameEvDup = await MasteryService.recordGameOutcome({
      studentId: studentA._id,
      gameId: `game_${ts}`,
      outcome: 'WIN',
      terminationReason: 'CHECKMATE',
      moveCount: 28,
      gameMode: 'MULTIPLAYER',
    });
    const tourneyEv1 = await MasteryService.recordTournamentChampion({
      studentId: studentA._id,
      tournamentId: `tourn_${ts}`,
      tournamentName: 'P10 Trophy',
    });
    const tourneyEvDup = await MasteryService.recordTournamentChampion({
      studentId: studentA._id,
      tournamentId: `tourn_${ts}`,
      tournamentName: 'P10 Trophy',
    });

    recordTest(
      'Puzzle failure drops FORK mastery & repeated attempt event is strictly idempotent',
      firstFailRes[0].masteryScore < INITIAL_MASTERY_PRIOR &&
        firstFailRes[0].updated &&
        duplicateFailRes[0].duplicatePrevented &&
        duplicateFailRes[0].masteryScore === firstFailRes[0].masteryScore
    );
    recordTest(
      'Lesson, Game & Tournament outcomes update mastery & block duplicate evidence processing',
      Boolean(afterFirstLesson && afterFirstLesson.masteryScore > INITIAL_MASTERY_PRIOR) &&
        afterFirstLesson?.evidenceCount === afterSecondLesson?.evidenceCount &&
        gameEv1[0].updated &&
        gameEvDup.every((r) => r.duplicatePrevented) &&
        tourneyEv1[0].updated &&
        tourneyEvDup.every((r) => r.duplicatePrevented)
    );

    // =========================================================================
    // 2. WEAKNESS DETECTION
    // =========================================================================
    console.log('\n[2/5] Ranked Multi-Factor Weakness Detection...');
    const weaknesses = await MasteryService.detectWeaknesses(studentA._id, 5);
    const forkWeakness = weaknesses.find((w) => w.skill === 'FORK');
    recordTest(
      'Weakness detector ranks FORK top with HIGH severity, confidence & explainable reason',
      Boolean(forkWeakness) &&
        weaknesses[0]?.skill === 'FORK' &&
        forkWeakness?.severity === 'HIGH' &&
        forkWeakness!.confidence > 0 &&
        forkWeakness!.reason.length > 10 &&
        forkWeakness!.childFriendlyReason.length > 10
    );

    // =========================================================================
    // 3. ELIGIBILITY, PREREQUISITES, DIFFICULTY ADAPTATION & DETERMINISM
    // =========================================================================
    console.log('\n[3/5] Content Filtering, Prerequisites, Difficulty Adaptation & Determinism...');
    // Add 3 recent failed attempts on loopedForkPuzzle so it is filtered out from recommendations
    await PuzzleAttempt.create([
      { studentId: studentA._id, puzzleId: loopedForkPuzzle._id, solved: false, mistakes: 2 },
      { studentId: studentA._id, puzzleId: loopedForkPuzzle._id, solved: false, mistakes: 2 },
      { studentId: studentA._id, puzzleId: loopedForkPuzzle._id, solved: false, mistakes: 1 },
    ]);

    const recRun1 = await RecommendationService.getRecommendations(studentA._id, 12);
    const recRun2 = await RecommendationService.getRecommendations(studentA._id, 12);

    const recIds = recRun1.recommendations.map((r) => r.contentId);
    const idsRun2 = recRun2.recommendations.map((r) => r.contentId);

    const containsDraft = recIds.includes(draftForkPuzzle._id.toString());
    const containsAdvPrereqLocked = recIds.includes(advForkPuzzle._id.toString());
    const containsCompletedLesson = recIds.includes(mateLesson._id.toString());
    const containsLoopedPuzzle = recIds.includes(loopedForkPuzzle._id.toString());
    const topRec = recRun1.recommendations[0];
    const easyForkIdx = recIds.indexOf(easyForkPuzzle._id.toString());
    const toughForkIdx = recIds.indexOf(hardForkPuzzle._id.toString());

    recordTest(
      'Recommendations are 100% deterministic for identical student state',
      JSON.stringify(recIds) === JSON.stringify(idsRun2) && recRun1.recommendations.length > 0
    );
    recordTest(
      'Top recommendation targets top weakness (FORK) with EASE_DOWN adaptation & human reason',
      topRec?.skill === 'FORK' &&
        recRun1.adaptation.mode === 'EASE_DOWN' &&
        topRec.reason.length > 10 &&
        (easyForkIdx === -1 || toughForkIdx === -1 || easyForkIdx < toughForkIdx)
    );
    recordTest(
      'Excludes unpublished drafts, prerequisite-locked ADVANCED_FORK, completed lesson & excessively attempted puzzle',
      !containsDraft &&
        !containsAdvPrereqLocked &&
        !containsCompletedLesson &&
        !containsLoopedPuzzle
    );

    // Now test prerequisite unlocking + STEP_UP adaptation on Student B with consecutive clean solves
    for (let i = 0; i < 4; i++) {
      await MasteryService.applySkillEvidence({
        studentId: studentB._id,
        skillId: 'FORK',
        evidenceKey: `STU_B_FORK_${i}_${ts}`,
        sourceType: 'PUZZLE_ATTEMPT',
        sourceId: `b_fork_${i}_${ts}`,
        rawDelta: 12,
        outcome: 'POSITIVE',
        mistakes: 0,
        hintsUsed: 0,
        difficulty: 1000,
        summary: 'Clean FORK solve',
      });
    }
    const recB = await RecommendationService.getRecommendations(studentB._id, 15);
    const advUnlockedForB = recB.recommendations.some(
      (r) => r.contentId === advForkPuzzle._id.toString()
    );
    recordTest(
      'Prerequisite unlocks ADVANCED_FORK once FORK >= 55 & clean streak triggers STEP_UP',
      advUnlockedForB &&
        recB.adaptation.mode === 'STEP_UP' &&
        recB.adaptation.targetDifficulty > 950,
      `mode=${recB.adaptation.mode}, target=${recB.adaptation.targetDifficulty}, advUnlocked=${advUnlockedForB}`
    );

    // =========================================================================
    // 4. PERSONALIZED LEARNING PATH & NEXT STEP APIS
    // =========================================================================
    console.log('\n[4/5] Student Adaptive APIs & Personalized Learning Path...');
    const [nextApi, recsApi, masteryApi, weakApi, pathApi, taxApi] = await Promise.all([
      apiJson(baseUrl, '/api/students/adaptive/next', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/adaptive/recommendations?limit=5', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/adaptive/mastery', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/adaptive/weaknesses', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/adaptive/learning-path', { token: tokenStudentA }),
      apiJson(baseUrl, '/api/students/adaptive/taxonomy', { token: tokenStudentA }),
    ]);

    const nextRec = nextApi.data.recommendation as Record<string, unknown> | undefined;
    const pathSteps = (pathApi.data.steps as Array<Record<string, unknown>>) || [];
    recordTest(
      'Student adaptive GET endpoints succeed with sanitized child-friendly payload (no scoreBreakdown)',
      nextApi.status === 200 &&
        Boolean(nextRec) &&
        !('scoreBreakdown' in (nextRec || {})) &&
        recsApi.status === 200 &&
        masteryApi.status === 200 &&
        weakApi.status === 200 &&
        taxApi.status === 200 &&
        pathApi.status === 200 &&
        pathSteps.length >= 3 &&
        pathApi.data.focusSkill === 'FORK'
    );

    // Ensure Student B mastery is isolated from Student A
    const studentBMasteryApi = await apiJson(baseUrl, '/api/students/adaptive/mastery', {
      token: tokenStudentB,
    });
    const studentBForkRow = (
      (studentBMasteryApi.data.skills as Array<Record<string, unknown>>) || []
    ).find((s) => s.skillId === 'FORK');
    recordTest(
      'Student mastery isolation verified (Student B does not inherit Student A failures)',
      studentBMasteryApi.status === 200 &&
        Number(studentBForkRow?.masteryScore || 0) > 75 &&
        !studentBMasteryApi.rawText.includes(studentA._id.toString())
    );

    // =========================================================================
    // 5. AUTHORIZATION & ROLE INTEGRATION (STUDENT / TEACHER / PARENT)
    // =========================================================================
    console.log('\n[5/5] Role Security, Teacher Diagnostics & Parent High-Level Summary...');
    const [unauthNext, teacherCallsNext, parentCallsMastery, mutateAttempt] = await Promise.all([
      apiJson(baseUrl, '/api/students/adaptive/next'),
      apiJson(baseUrl, '/api/students/adaptive/next', { token: tokenTeacherA }),
      apiJson(baseUrl, '/api/students/adaptive/mastery', { token: tokenParentA }),
      apiJson(baseUrl, '/api/students/adaptive/mastery', {
        method: 'POST',
        token: tokenStudentA,
        body: { skillId: 'FORK', masteryScore: 100 },
      }),
    ]);

    recordTest(
      'Student adaptive APIs reject unauthenticated (401), non-student roles (403) & frontend mastery writes (404)',
      unauthNext.status === 401 &&
        teacherCallsNext.status === 403 &&
        parentCallsMastery.status === 403 &&
        mutateAttempt.status === 404
    );

    const [teacherAGetA, teacherBGetA, parentAGetA, parentBGetA] = await Promise.all([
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

    const teacherAdaptive = teacherAGetA.data.adaptive as Record<string, unknown> | undefined;
    const parentAdaptive = parentAGetA.data.adaptive as Record<string, unknown> | undefined;
    const parentSummary = parentAdaptive?.parentSummary as Record<string, unknown> | undefined;

    recordTest(
      'Teacher A sees Student A adaptive weaknesses & recommendations; Teacher B blocked (403)',
      teacherAGetA.status === 200 &&
        Array.isArray(teacherAdaptive?.weakestSkills) &&
        (teacherAdaptive!.weakestSkills as unknown[]).length > 0 &&
        Boolean(teacherAdaptive?.recommendedNext) &&
        teacherBGetA.status === 403
    );
    recordTest(
      'Parent A sees safe high-level adaptive summary without PII; Parent B blocked (403)',
      parentAGetA.status === 200 &&
        Boolean(parentSummary?.currentLearningFocus) &&
        Boolean(parentSummary?.needsPracticeLabel) &&
        Boolean(parentSummary?.nextGoal) &&
        !parentAGetA.rawText.includes(codeA) &&
        !parentAGetA.rawText.includes('passwordHash') &&
        parentBGetA.status === 403
    );

    console.log('\n==============================================================');
    console.log(`PHASE 10 VERIFICATION RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
    console.log('==============================================================\n');

    if (testsFailed > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error('\n❌ PHASE 10 VERIFICATION SCRIPT ERROR:', error);
    process.exitCode = 1;
  } finally {
    if (createdStudentIds.length > 0) {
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

runPhase10Verification();
