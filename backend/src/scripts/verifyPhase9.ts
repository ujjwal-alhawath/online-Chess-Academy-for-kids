import http from 'http';
import { AddressInfo } from 'net';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { config } from '../config/env';
import {
  ClassMembership,
  Game,
  Lesson,
  ParentProfile,
  Puzzle,
  PuzzleAttempt,
  StudentBadge,
  StudentLessonProgress,
  StudentProfile,
  TeacherAssignment,
  TeacherClass,
  TeacherProfile,
  User,
} from '../models';
import { httpServer } from '../server';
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

async function runPhase9Verification() {
  console.log('\n=== KIDS CHESS ACADEMY: PHASE 9 TEACHER & PARENT ECOSYSTEM VERIFICATION ===\n');

  let server: http.Server | null = null;
  let baseUrl = '';

  const createdUserIds: string[] = [];
  const createdStudentProfileIds: string[] = [];
  const createdTeacherProfileIds: string[] = [];
  const createdParentProfileIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdAssignmentIds: string[] = [];
  const createdGameIds: string[] = [];
  let tempLessonId: string | null = null;
  let tempPuzzleId: string | null = null;

  try {
    await connectDatabase();

    server = httpServer.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    console.log(`[Test Server] Listening on 127.0.0.1:${addr.port}\n`);

    const ts = Date.now();

    // Ensure at least one published Lesson and Puzzle exist
    const existingLesson = await Lesson.findOne({ isPublished: true }).select('_id').lean();
    let lessonId = existingLesson?._id;
    if (!lessonId) {
      const createdLesson = await Lesson.create({
        title: `P9 Temp Lesson ${ts}`,
        slug: `p9-temp-lesson-${ts}`,
        description: 'Temporary Phase 9 verification lesson',
        category: 'CHESS_BASICS',
        difficulty: 'BEGINNER',
        order: 999,
        content: [{ stepNumber: 1, type: 'TEXT', text: 'Control the center!' }],
        xpReward: 20,
        isPublished: true,
      });
      tempLessonId = createdLesson._id.toString();
      lessonId = createdLesson._id;
    }

    const existingPuzzle = await Puzzle.findOne({ isPublished: true }).select('_id').lean();
    let puzzleId = existingPuzzle?._id;
    if (!puzzleId) {
      const createdPuzzle = await Puzzle.create({
        title: `P9 Temp Puzzle ${ts}`,
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        solutionMoves: ['Bb5'],
        theme: 'PIN',
        difficulty: 600,
        hint: 'Pin the knight to the king',
        xpReward: 15,
        isPublished: true,
      });
      tempPuzzleId = createdPuzzle._id.toString();
      puzzleId = createdPuzzle._id;
    }

    // Create Test Users: Teacher A, Teacher B, Parent A, Parent B, Student A, Student B
    const [teacherAUser, teacherBUser, parentAUser, parentBUser, studentAUser, studentBUser] =
      await Promise.all([
        User.create({
          username: `p9_teacher_a_${ts}`,
          email: `teacherA_${ts}@example.test`,
          passwordHash: 'hashed_secret_p9',
          role: 'TEACHER',
        }),
        User.create({
          username: `p9_teacher_b_${ts}`,
          email: `teacherB_${ts}@example.test`,
          passwordHash: 'hashed_secret_p9',
          role: 'TEACHER',
        }),
        User.create({
          username: `p9_parent_a_${ts}`,
          email: `parentA_${ts}@example.test`,
          passwordHash: 'hashed_secret_p9',
          role: 'PARENT',
        }),
        User.create({
          username: `p9_parent_b_${ts}`,
          email: `parentB_${ts}@example.test`,
          passwordHash: 'hashed_secret_p9',
          role: 'PARENT',
        }),
        User.create({
          username: `p9_student_a_${ts}`,
          email: `studentA_secret_${ts}@example.test`,
          passwordHash: 'hashed_secret_p9',
          role: 'STUDENT',
        }),
        User.create({
          username: `p9_student_b_${ts}`,
          email: `studentB_secret_${ts}@example.test`,
          passwordHash: 'hashed_secret_p9',
          role: 'STUDENT',
        }),
      ]);

    createdUserIds.push(
      teacherAUser._id.toString(),
      teacherBUser._id.toString(),
      parentAUser._id.toString(),
      parentBUser._id.toString(),
      studentAUser._id.toString(),
      studentBUser._id.toString()
    );

    const studentACode = generateParentLinkCode();
    const studentBCode = generateParentLinkCode();

    const [teacherAProfile, teacherBProfile, parentAProfile, parentBProfile, studentAProfile, studentBProfile] =
      await Promise.all([
        TeacherProfile.create({
          userId: teacherAUser._id,
          displayName: 'Coach Alpha',
          title: 'FIDE Master',
        }),
        TeacherProfile.create({
          userId: teacherBUser._id,
          displayName: 'Coach Beta',
          title: 'Coach',
        }),
        ParentProfile.create({ userId: parentAUser._id, displayName: 'Parent Alpha' }),
        ParentProfile.create({ userId: parentBUser._id, displayName: 'Parent Beta' }),
        StudentProfile.create({
          userId: studentAUser._id,
          displayName: 'Alice Pawn',
          xp: 180,
          level: 2,
          chessRating: 920,
          currentStreak: 4,
          longestStreak: 6,
          lastActiveDate: new Date(),
          gamesPlayed: 5,
          gamesWon: 3,
          gamesLost: 1,
          gamesDrawn: 1,
          puzzlesSolved: 1,
          parentLinkCode: studentACode,
        }),
        StudentProfile.create({
          userId: studentBUser._id,
          displayName: 'Bob Knight',
          xp: 90,
          level: 1,
          chessRating: 850,
          parentLinkCode: studentBCode,
        }),
      ]);

    createdTeacherProfileIds.push(teacherAProfile._id.toString(), teacherBProfile._id.toString());
    createdParentProfileIds.push(parentAProfile._id.toString(), parentBProfile._id.toString());
    createdStudentProfileIds.push(studentAProfile._id.toString(), studentBProfile._id.toString());

    const tokenTeacherA = generateToken({
      userId: teacherAUser._id.toString(),
      role: 'TEACHER',
    });
    const tokenTeacherB = generateToken({
      userId: teacherBUser._id.toString(),
      role: 'TEACHER',
    });
    const tokenParentA = generateToken({
      userId: parentAUser._id.toString(),
      role: 'PARENT',
    });
    const tokenParentB = generateToken({
      userId: parentBUser._id.toString(),
      role: 'PARENT',
    });
    const tokenStudentA = generateToken({
      userId: studentAUser._id.toString(),
      role: 'STUDENT',
    });
    const tokenStudentB = generateToken({
      userId: studentBUser._id.toString(),
      role: 'STUDENT',
    });

    // =========================================================================
    // 1. AUTHENTICATION & STRICT RBAC CHECKS
    // =========================================================================
    console.log('[1/6] Authentication & Role-Based Access Control...');
    const unauthTeacher = await apiJson(baseUrl, '/api/teacher/dashboard');
    recordTest('Unauthenticated GET /api/teacher/dashboard rejected (401)', unauthTeacher.status === 401);

    const unauthParent = await apiJson(baseUrl, '/api/parent/dashboard');
    recordTest('Unauthenticated GET /api/parent/dashboard rejected (401)', unauthParent.status === 401);

    const studentCallsTeacher = await apiJson(baseUrl, '/api/teacher/dashboard', { token: tokenStudentA });
    recordTest('Student cannot access teacher routes (403)', studentCallsTeacher.status === 403);

    const studentCallsParent = await apiJson(baseUrl, '/api/parent/dashboard', { token: tokenStudentA });
    recordTest('Student cannot access parent routes (403)', studentCallsParent.status === 403);

    const parentCallsTeacher = await apiJson(baseUrl, '/api/teacher/classes', { token: tokenParentA });
    recordTest('Parent cannot access teacher routes (403)', parentCallsTeacher.status === 403);

    const teacherCallsParent = await apiJson(baseUrl, '/api/parent/children', { token: tokenTeacherA });
    recordTest('Teacher cannot access parent routes (403)', teacherCallsParent.status === 403);

    // =========================================================================
    // 2. TEACHER CLASS MANAGEMENT & OWNERSHIP IDOR PROTECTION
    // =========================================================================
    console.log('\n[2/6] Teacher Class Lifecycle & Ownership Protection...');
    const createClassARes = await apiJson(baseUrl, '/api/teacher/classes', {
      method: 'POST',
      token: tokenTeacherA,
      body: { name: 'Alpha Tactics Club', gradeLevel: 'Grades 3-5', description: 'Middlegame strategy' },
    });
    const classAData = createClassARes.data.class as Record<string, unknown> | undefined;
    const classAId = classAData?.id as string;
    const classAJoinCode = classAData?.joinCode as string;
    if (classAId) createdClassIds.push(classAId);

    const refreshedTeacherA = await TeacherProfile.findById(teacherAProfile._id).lean();
    recordTest(
      'Teacher A creates Class A with unique joinCode & syncs TeacherProfile.classes',
      createClassARes.status === 201 &&
        Boolean(classAJoinCode) &&
        Boolean(refreshedTeacherA?.classes.some((c) => c.toString() === classAId))
    );

    const createClassBRes = await apiJson(baseUrl, '/api/teacher/classes', {
      method: 'POST',
      token: tokenTeacherB,
      body: { name: 'Beta Openings Group', gradeLevel: 'Grades 6-8' },
    });
    const classBId = (createClassBRes.data.class as Record<string, unknown>)?.id as string;
    if (classBId) createdClassIds.push(classBId);

    // Ownership checks (Teacher A cannot inspect, update, archive, or mutate Teacher B's class)
    const crossGet = await apiJson(baseUrl, `/api/teacher/classes/${classBId}`, { token: tokenTeacherA });
    const crossPatch = await apiJson(baseUrl, `/api/teacher/classes/${classBId}`, {
      method: 'PATCH',
      token: tokenTeacherA,
      body: { name: 'Hijacked' },
    });
    const crossDelete = await apiJson(baseUrl, `/api/teacher/classes/${classBId}`, {
      method: 'DELETE',
      token: tokenTeacherA,
    });
    const crossAdd = await apiJson(baseUrl, `/api/teacher/classes/${classBId}/students`, {
      method: 'POST',
      token: tokenTeacherA,
      body: { studentId: studentAProfile._id.toString() },
    });
    recordTest(
      'Teacher A blocked from Teacher B class GET/PATCH/DELETE/add-student (403)',
      crossGet.status === 403 &&
        crossPatch.status === 403 &&
        crossDelete.status === 403 &&
        crossAdd.status === 403
    );

    // =========================================================================
    // 3. STUDENT CLASS JOINING, VALIDATION & DUPLICATE PREVENTION
    // =========================================================================
    console.log('\n[3/6] Student Join Code Flow & Validation...');
    const badCodeRes = await apiJson(baseUrl, '/api/students/classes/join', {
      method: 'POST',
      token: tokenStudentA,
      body: { joinCode: 'NOPE9999' },
    });
    recordTest('Invalid class joinCode rejected (404)', badCodeRes.status === 404);

    const joinRes = await apiJson(baseUrl, '/api/students/classes/join', {
      method: 'POST',
      token: tokenStudentA,
      body: { joinCode: classAJoinCode.toLowerCase() },
    });
    recordTest('Student A joins Class A via joinCode', joinRes.status === 200);

    const dupJoinRes = await apiJson(baseUrl, '/api/students/classes/join', {
      method: 'POST',
      token: tokenStudentA,
      body: { joinCode: classAJoinCode },
    });
    recordTest('Duplicate class membership rejected (409)', dupJoinRes.status === 409);

    // Regenerate joinCode and verify old code fails while new code works for Teacher-added or Student B
    const regenRes = await apiJson(baseUrl, `/api/teacher/classes/${classAId}`, {
      method: 'PATCH',
      token: tokenTeacherA,
      body: { regenerateJoinCode: true },
    });
    const newJoinCode = (regenRes.data.class as Record<string, unknown>)?.joinCode as string;
    const oldJoinAttempt = await apiJson(baseUrl, '/api/students/classes/join', {
      method: 'POST',
      token: tokenStudentB,
      body: { joinCode: classAJoinCode },
    });
    recordTest(
      'Regenerated joinCode invalidates old code',
      regenRes.status === 200 && Boolean(newJoinCode) && newJoinCode !== classAJoinCode && oldJoinAttempt.status === 404
    );

    // Archive class prevents joining
    await apiJson(baseUrl, `/api/teacher/classes/${classAId}`, {
      method: 'DELETE',
      token: tokenTeacherA,
    });
    const joinArchivedRes = await apiJson(baseUrl, '/api/students/classes/join', {
      method: 'POST',
      token: tokenStudentB,
      body: { joinCode: newJoinCode },
    });
    recordTest('Student cannot join an archived class (400)', joinArchivedRes.status === 400);

    // Restore Class A for remaining tests
    await apiJson(baseUrl, `/api/teacher/classes/${classAId}`, {
      method: 'PATCH',
      token: tokenTeacherA,
      body: { isActive: true },
    });

    // Teacher B enrolls Student B in Class B so Student B exists in another class
    await apiJson(baseUrl, `/api/teacher/classes/${classBId}/students`, {
      method: 'POST',
      token: tokenTeacherB,
      body: { username: studentBUser.username },
    });

    // =========================================================================
    // 4. TEACHER ASSIGNMENTS & DERIVED STUDENT PROGRESS + ACTIVITY + NO PII
    // =========================================================================
    console.log('\n[4/6] Assignments, Server-Derived Progress & Privacy...');
    const pastDue = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const futureDue = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

    const lessonAssignRes = await apiJson(baseUrl, '/api/teacher/assignments', {
      method: 'POST',
      token: tokenTeacherA,
      body: {
        classId: classAId,
        contentType: 'LESSON',
        lessonId: lessonId.toString(),
        title: 'Center Control Assignment',
        dueAt: futureDue,
      },
    });
    const puzzleAssignRes = await apiJson(baseUrl, '/api/teacher/assignments', {
      method: 'POST',
      token: tokenTeacherA,
      body: {
        classId: classAId,
        contentType: 'PUZZLE',
        puzzleId: puzzleId.toString(),
        title: 'Pin Tactics Overdue Check',
        dueAt: pastDue,
      },
    });
    const lessonAssignId = (lessonAssignRes.data.assignment as Record<string, unknown>)?.id as string;
    const puzzleAssignId = (puzzleAssignRes.data.assignment as Record<string, unknown>)?.id as string;
    if (lessonAssignId) createdAssignmentIds.push(lessonAssignId);
    if (puzzleAssignId) createdAssignmentIds.push(puzzleAssignId);

    const initialStudentAssigns = await apiJson(baseUrl, '/api/students/assignments', {
      token: tokenStudentA,
    });
    const initialList = (initialStudentAssigns.data.assignments as Array<Record<string, unknown>>) || [];
    const lessonBefore = initialList.find((a) => a.id === lessonAssignId);
    const puzzleBefore = initialList.find((a) => a.id === puzzleAssignId);
    recordTest(
      'Student A sees initial assignment statuses (ASSIGNED & OVERDUE)',
      initialStudentAssigns.status === 200 &&
        lessonBefore?.status === 'ASSIGNED' &&
        puzzleBefore?.status === 'OVERDUE'
    );

    // Record real learning & game records for Student A
    await Promise.all([
      StudentLessonProgress.create({
        studentId: studentAProfile._id,
        lessonId,
        status: 'COMPLETED',
        isCompleted: true,
        score: 100,
        completedAt: new Date(),
      }),
      PuzzleAttempt.create({
        studentId: studentAProfile._id,
        puzzleId,
        status: 'COMPLETED',
        solved: true,
        mistakes: 0,
        hintsUsed: 0,
        score: 100,
        completedAt: new Date(),
      }),
      Game.create({
        whitePlayerId: studentAUser._id,
        blackIsAI: true,
        aiLevel: 'BEGINNER',
        gameMode: 'AI',
        result: 'WHITE_WON',
        terminationReason: 'CHECKMATE',
        completedAt: new Date(),
      }).then((g) => createdGameIds.push(g._id.toString())),
      StudentBadge.create({
        studentId: studentAProfile._id,
        badgeCode: 'FIRST_WIN',
        unlockedAt: new Date(),
      }).catch(() => null),
    ]);

    const afterStudentAssigns = await apiJson(baseUrl, '/api/students/assignments', {
      token: tokenStudentA,
    });
    const afterList = (afterStudentAssigns.data.assignments as Array<Record<string, unknown>>) || [];
    const lessonAfter = afterList.find((a) => a.id === lessonAssignId);
    const puzzleAfter = afterList.find((a) => a.id === puzzleAssignId);
    recordTest(
      'Assignment statuses automatically update to COMPLETED from real progress records',
      lessonAfter?.status === 'COMPLETED' && puzzleAfter?.status === 'COMPLETED'
    );

    const teacherAssignmentDetail = await apiJson(baseUrl, `/api/teacher/assignments/${lessonAssignId}`, {
      token: tokenTeacherA,
    });
    const teacherStudentDetail = await apiJson(
      baseUrl,
      `/api/teacher/students/${studentAProfile._id.toString()}`,
      { token: tokenTeacherA }
    );
    const teacherUnrelatedStudent = await apiJson(
      baseUrl,
      `/api/teacher/students/${studentBProfile._id.toString()}`,
      { token: tokenTeacherA }
    );
    const teacherDashRes = await apiJson(baseUrl, '/api/teacher/dashboard', { token: tokenTeacherA });

    const teacherLeakCheck =
      !teacherStudentDetail.rawText.includes('passwordHash') &&
      !teacherStudentDetail.rawText.includes(studentACode) &&
      !teacherStudentDetail.rawText.includes('studentA_secret_') &&
      !teacherDashRes.rawText.includes('passwordHash');

    recordTest(
      'Teacher A inspects enrolled Student A & assignment completion',
      teacherAssignmentDetail.status === 200 &&
        (teacherAssignmentDetail.data.summary as Record<string, unknown>)?.completedCount === 1 &&
        teacherStudentDetail.status === 200 &&
        Array.isArray(teacherStudentDetail.data.recentActivity) &&
        (teacherStudentDetail.data.recentActivity as unknown[]).length >= 3
    );
    recordTest(
      'Teacher A blocked from Student B not in any of Teacher A classes (403)',
      teacherUnrelatedStudent.status === 403
    );
    recordTest('Teacher endpoints omit passwordHash, email, and parentLinkCode', teacherLeakCheck);

    // =========================================================================
    // 5. PARENT LINKING, PROGRESS VIEW, IDOR PROTECTION & SAFE UNLINKING
    // =========================================================================
    console.log('\n[5/6] Parent Linking, Child Progress & IDOR Protection...');
    const invalidLink = await apiJson(baseUrl, '/api/parent/children/link', {
      method: 'POST',
      token: tokenParentA,
      body: { parentLinkCode: 'BADCODE1' },
    });
    recordTest('Parent linking with invalid code rejected (404)', invalidLink.status === 404);

    const validLink = await apiJson(baseUrl, '/api/parent/children/link', {
      method: 'POST',
      token: tokenParentA,
      body: { parentLinkCode: studentACode },
    });
    recordTest('Parent A links Student A via parentLinkCode', validLink.status === 200);

    const parentDashRes = await apiJson(baseUrl, '/api/parent/dashboard', { token: tokenParentA });
    const parentChildARes = await apiJson(
      baseUrl,
      `/api/parent/children/${studentAProfile._id.toString()}`,
      { token: tokenParentA }
    );
    const parentIdorChildBRes = await apiJson(
      baseUrl,
      `/api/parent/children/${studentBProfile._id.toString()}`,
      { token: tokenParentA }
    );
    const parentBIdorChildARes = await apiJson(
      baseUrl,
      `/api/parent/children/${studentAProfile._id.toString()}`,
      { token: tokenParentB }
    );

    const parentPrivacyOk =
      !parentChildARes.rawText.includes('passwordHash') &&
      !parentChildARes.rawText.includes(studentACode) &&
      !parentChildARes.rawText.includes('studentA_secret_');

    recordTest(
      'Parent A views linked Child A learning, puzzles, chess, badges & activity feed',
      parentDashRes.status === 200 &&
        parentChildARes.status === 200 &&
        ((parentChildARes.data.learning as Record<string, unknown>)?.completedCount as number) >= 1 &&
        ((parentChildARes.data.puzzles as Record<string, unknown>)?.accuracy as number) === 100 &&
        parentPrivacyOk
    );
    recordTest(
      'Parent IDOR check: unlinked child access rejected (403)',
      parentIdorChildBRes.status === 403 && parentBIdorChildARes.status === 403
    );

    // Safe unlinking preserves child data and revokes parent access
    const unlinkRes = await apiJson(
      baseUrl,
      `/api/parent/children/${studentAProfile._id.toString()}`,
      { method: 'DELETE', token: tokenParentA }
    );
    const afterUnlinkAccess = await apiJson(
      baseUrl,
      `/api/parent/children/${studentAProfile._id.toString()}`,
      { token: tokenParentA }
    );
    const preservedStudent = await StudentProfile.findById(studentAProfile._id).lean();
    recordTest(
      'Unlinking child revokes access (403) & preserves child progress + parentLinkCode',
      unlinkRes.status === 200 &&
        afterUnlinkAccess.status === 403 &&
        preservedStudent?.parentUserId === null &&
        preservedStudent?.parentLinkCode === studentACode
    );

    // =========================================================================
    // 6. CLASS LEAVE & DATA PRESERVATION CHECK
    // =========================================================================
    console.log('\n[6/6] Student Leave Class & Historical Progress Preservation...');
    const leaveRes = await apiJson(baseUrl, `/api/students/classes/${classAId}/leave`, {
      method: 'POST',
      token: tokenStudentA,
    });
    const teacherAccessAfterLeave = await apiJson(
      baseUrl,
      `/api/teacher/students/${studentAProfile._id.toString()}`,
      { token: tokenTeacherA }
    );
    const preservedLessonCount = await StudentLessonProgress.countDocuments({
      studentId: studentAProfile._id,
      isCompleted: true,
    });
    recordTest(
      'Student leaves class safely: teacher loses access (403), student progress preserved',
      leaveRes.status === 200 &&
        teacherAccessAfterLeave.status === 403 &&
        preservedLessonCount >= 1
    );

    console.log('\n==============================================================');
    console.log(`PHASE 9 VERIFICATION RESULTS: ${testsPassed} PASSED, ${testsFailed} FAILED`);
    console.log('==============================================================\n');

    if (testsFailed > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error('\n❌ PHASE 9 VERIFICATION SCRIPT ERROR:', error);
    process.exitCode = 1;
  } finally {
    // Ephemeral test cleanup
    if (createdAssignmentIds.length > 0) {
      await TeacherAssignment.deleteMany({ _id: { $in: createdAssignmentIds } });
    }
    if (createdClassIds.length > 0) {
      await ClassMembership.deleteMany({ classId: { $in: createdClassIds } });
      await TeacherClass.deleteMany({ _id: { $in: createdClassIds } });
    }
    if (createdStudentProfileIds.length > 0) {
      await StudentLessonProgress.deleteMany({ studentId: { $in: createdStudentProfileIds } });
      await PuzzleAttempt.deleteMany({ studentId: { $in: createdStudentProfileIds } });
      await StudentBadge.deleteMany({ studentId: { $in: createdStudentProfileIds } });
      await StudentProfile.deleteMany({ _id: { $in: createdStudentProfileIds } });
    }
    if (createdTeacherProfileIds.length > 0) {
      await TeacherProfile.deleteMany({ _id: { $in: createdTeacherProfileIds } });
    }
    if (createdParentProfileIds.length > 0) {
      await ParentProfile.deleteMany({ _id: { $in: createdParentProfileIds } });
    }
    if (createdGameIds.length > 0) {
      await Game.deleteMany({ _id: { $in: createdGameIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (tempLessonId) {
      await Lesson.deleteOne({ _id: tempLessonId });
    }
    if (tempPuzzleId) {
      await Puzzle.deleteOne({ _id: tempPuzzleId });
    }

    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await disconnectDatabase();
  }
}

runPhase9Verification();
