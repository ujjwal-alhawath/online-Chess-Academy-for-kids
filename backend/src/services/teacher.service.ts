import crypto from 'crypto';
import { Types } from 'mongoose';
import {
  ClassMembership,
  Game,
  ITeacherAssignment,
  ITeacherClass,
  ITeacherProfile,
  Lesson,
  Puzzle,
  PuzzleAttempt,
  StudentLessonProgress,
  StudentProfile,
  TeacherAssignment,
  TeacherClass,
  TeacherProfile,
  TournamentParticipant,
  User,
} from '../models';
import {
  ActivityService,
  buildAssignmentProgressMaps,
  createHttpError,
  deriveAssignmentStatus,
} from './activity.service';

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateJoinCodeCandidate(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return code;
}

function assertValidObjectId(id: string, label: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw createHttpError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(id);
}

function getTargetId(
  assignment: Pick<ITeacherAssignment, 'contentType' | 'lessonId' | 'puzzleId'>
): Types.ObjectId | null {
  const raw =
    assignment.contentType === 'LESSON' ? assignment.lessonId : assignment.puzzleId;
  if (!raw) return null;
  return raw instanceof Types.ObjectId
    ? raw
    : (raw as unknown as { _id: Types.ObjectId })._id;
}

export class TeacherService {
  private static async resolveTeacherProfile(userId: string): Promise<ITeacherProfile> {
    const profile = await TeacherProfile.findOne({ userId: new Types.ObjectId(userId) });
    if (!profile) {
      throw createHttpError(404, 'Teacher profile not found');
    }
    return profile;
  }

  private static async generateUniqueJoinCode(): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateJoinCodeCandidate(8);
      const exists = await TeacherClass.exists({ joinCode: candidate });
      if (!exists) {
        return candidate;
      }
    }
    throw createHttpError(500, 'Could not generate unique class join code');
  }

  private static async assertOwnedClass(
    teacherProfileId: Types.ObjectId,
    classId: string
  ): Promise<ITeacherClass> {
    const objectId = assertValidObjectId(classId, 'class ID');
    const cls = await TeacherClass.findById(objectId);
    if (!cls) {
      throw createHttpError(404, 'Class not found');
    }
    if (cls.teacherId.toString() !== teacherProfileId.toString()) {
      throw createHttpError(403, 'You do not have permission to access this class');
    }
    return cls;
  }

  /**
   * Teacher Overview Dashboard with simple batched analytics across owned classes.
   */
  static async getDashboard(teacherUserId: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const classes = await TeacherClass.find({ teacherId: teacher._id })
      .sort({ isActive: -1, createdAt: -1 })
      .lean();

    const classIds = classes.map((c) => c._id);
    const activeClasses = classes.filter((c) => c.isActive);
    const uniqueStudentIdMap = new Map<string, Types.ObjectId>();
    for (const c of activeClasses) {
      for (const sid of c.studentIds) {
        uniqueStudentIdMap.set(sid.toString(), sid);
      }
    }
    const allActiveStudentIds = Array.from(uniqueStudentIdMap.values());

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      students,
      completedLessonRows,
      puzzleAggRows,
      assignments,
      tournamentPartsCount,
      distinctTournamentsCount,
    ] = await Promise.all([
      allActiveStudentIds.length > 0
        ? StudentProfile.find({ _id: { $in: allActiveStudentIds } })
            .select(
              '_id userId displayName avatar chessRating xp level currentStreak lastActiveDate gamesPlayed gamesWon gamesLost gamesDrawn puzzlesSolved'
            )
            .lean()
        : Promise.resolve([]),
      allActiveStudentIds.length > 0
        ? StudentLessonProgress.aggregate([
            { $match: { studentId: { $in: allActiveStudentIds }, isCompleted: true } },
            { $group: { _id: '$studentId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      allActiveStudentIds.length > 0
        ? PuzzleAttempt.aggregate([
            { $match: { studentId: { $in: allActiveStudentIds } } },
            {
              $group: {
                _id: '$studentId',
                totalAttempts: { $sum: 1 },
                solvedAttempts: { $sum: { $cond: ['$solved', 1, 0] } },
              },
            },
          ])
        : Promise.resolve([]),
      classIds.length > 0
        ? TeacherAssignment.find({ classId: { $in: classIds }, status: 'ACTIVE' })
            .sort({ publishedAt: -1 })
            .populate('lessonId', 'title category difficulty')
            .populate('puzzleId', 'title theme difficulty')
            .lean()
        : Promise.resolve([]),
      allActiveStudentIds.length > 0
        ? TournamentParticipant.countDocuments({ studentId: { $in: allActiveStudentIds } })
        : Promise.resolve(0),
      allActiveStudentIds.length > 0
        ? TournamentParticipant.distinct('tournamentId', {
            studentId: { $in: allActiveStudentIds },
          }).then((ids) => ids.length)
        : Promise.resolve(0),
    ]);

    const studentMap = new Map(students.map((s) => [s._id.toString(), s]));
    const lessonsCompletedByStudent = new Map(
      completedLessonRows.map((r) => [r._id.toString(), Number(r.count || 0)])
    );
    const puzzleStatsByStudent = new Map(
      puzzleAggRows.map((r) => [
        r._id.toString(),
        {
          totalAttempts: Number(r.totalAttempts || 0),
          solvedAttempts: Number(r.solvedAttempts || 0),
        },
      ])
    );

    const studentUserIds = students.map((s) => s.userId);
    const studentNameByUserId = new Map(students.map((s) => [s.userId.toString(), s.displayName]));

    const [{ lessonProgressMap, puzzleAttemptMap }, recentGames, recentActivity] =
      await Promise.all([
        buildAssignmentProgressMaps(allActiveStudentIds, assignments),
        studentUserIds.length > 0
          ? Game.find({
              $or: [
                { whitePlayerId: { $in: studentUserIds } },
                { blackPlayerId: { $in: studentUserIds } },
              ],
              result: { $ne: 'IN_PROGRESS' },
            })
              .sort({ completedAt: -1, updatedAt: -1 })
              .limit(10)
              .lean()
          : Promise.resolve([]),
        ActivityService.getStudentActivityFeed(
          students.map((s) => ({
            _id: s._id,
            userId: s.userId,
            displayName: s.displayName,
          })),
          15
        ),
      ]);

    const activeStudentsCount = students.filter(
      (s) => s.lastActiveDate && new Date(s.lastActiveDate) >= sevenDaysAgo
    ).length;

    const totalLessonsCompleted = Array.from(lessonsCompletedByStudent.values()).reduce(
      (sum, c) => sum + c,
      0
    );
    const totalPuzzlesSolved = students.reduce((sum, s) => sum + (s.puzzlesSolved || 0), 0);

    const assignmentsByClass = new Map<string, typeof assignments>();
    for (const a of assignments) {
      const cid = a.classId.toString();
      const list = assignmentsByClass.get(cid) || [];
      list.push(a);
      assignmentsByClass.set(cid, list);
    }

    const classPerformanceSummary = classes.map((cls) => {
      const classStudents = cls.studentIds
        .map((id) => studentMap.get(id.toString()))
        .filter((s): s is NonNullable<typeof s> => Boolean(s));

      const count = classStudents.length;
      const avgRating = count
        ? Math.round(classStudents.reduce((s, st) => s + st.chessRating, 0) / count)
        : 0;
      const avgXp = count
        ? Math.round(classStudents.reduce((s, st) => s + st.xp, 0) / count)
        : 0;
      const classLessonsCompleted = classStudents.reduce(
        (s, st) => s + (lessonsCompletedByStudent.get(st._id.toString()) || 0),
        0
      );
      const classPuzzlesSolved = classStudents.reduce(
        (s, st) => s + (st.puzzlesSolved || 0),
        0
      );

      const classAssignments = assignmentsByClass.get(cls._id.toString()) || [];
      let totalAssignmentCells = 0;
      let completedAssignmentCells = 0;

      for (const a of classAssignments) {
        const targetId = getTargetId(a);
        for (const st of classStudents) {
          totalAssignmentCells++;
          const stStatus = deriveAssignmentStatus(
            {
              contentType: a.contentType,
              lessonId: a.contentType === 'LESSON' ? targetId : null,
              puzzleId: a.contentType === 'PUZZLE' ? targetId : null,
              dueAt: a.dueAt,
            },
            st._id.toString(),
            lessonProgressMap,
            puzzleAttemptMap
          );
          if (stStatus === 'COMPLETED') {
            completedAssignmentCells++;
          }
        }
      }

      return {
        id: cls._id.toString(),
        name: cls.name,
        gradeLevel: cls.gradeLevel,
        joinCode: cls.joinCode,
        isActive: cls.isActive,
        studentCount: cls.studentIds.length,
        avgRating,
        avgXp,
        lessonsCompleted: classLessonsCompleted,
        puzzlesSolved: classPuzzlesSolved,
        assignmentCount: classAssignments.length,
        assignmentCompletionRate:
          totalAssignmentCells > 0
            ? Math.round((completedAssignmentCells / totalAssignmentCells) * 100)
            : 0,
      };
    });

    return {
      teacher: {
        id: teacher._id.toString(),
        displayName: teacher.displayName,
        title: teacher.title,
      },
      metrics: {
        totalClasses: classes.length,
        activeClasses: activeClasses.length,
        totalStudents: students.length,
        activeStudents: activeStudentsCount,
        totalAssignments: assignments.length,
        lessonsCompleted: totalLessonsCompleted,
        puzzlesSolved: totalPuzzlesSolved,
        tournamentEntries: tournamentPartsCount,
        tournamentsJoined: distinctTournamentsCount,
      },
      classPerformanceSummary,
      recentAssignments: assignments.slice(0, 6).map((a) => ({
        id: a._id.toString(),
        classId: a.classId.toString(),
        title: a.title,
        contentType: a.contentType,
        dueAt: a.dueAt ? new Date(a.dueAt).toISOString() : null,
        publishedAt: new Date(a.publishedAt).toISOString(),
        status: a.status,
      })),
      recentGames: recentGames.map((g) => {
        const whiteName =
          (g.whitePlayerId && studentNameByUserId.get(g.whitePlayerId.toString())) ||
          (g.whiteIsAI ? `AI (${g.aiLevel || 'Standard'})` : 'Opponent');
        const blackName =
          (g.blackPlayerId && studentNameByUserId.get(g.blackPlayerId.toString())) ||
          (g.blackIsAI ? `AI (${g.aiLevel || 'Standard'})` : 'Opponent');
        return {
          id: g._id.toString(),
          gameMode: g.gameMode,
          whitePlayerName: whiteName,
          blackPlayerName: blackName,
          result: g.result,
          terminationReason: g.terminationReason,
          completedAt: (g.completedAt || g.updatedAt).toISOString(),
        };
      }),
      recentActivity,
      studentHighlights: students
        .slice()
        .sort((a, b) => b.xp - a.xp)
        .slice(0, 5)
        .map((s) => {
          const pStats = puzzleStatsByStudent.get(s._id.toString());
          return {
            id: s._id.toString(),
            displayName: s.displayName,
            avatar: s.avatar,
            rating: s.chessRating,
            level: s.level,
            xp: s.xp,
            streak: s.currentStreak,
            lessonsCompleted: lessonsCompletedByStudent.get(s._id.toString()) || 0,
            puzzlesSolved: s.puzzlesSolved,
            puzzleAccuracy:
              pStats && pStats.totalAttempts > 0
                ? Math.round((pStats.solvedAttempts / pStats.totalAttempts) * 100)
                : 0,
          };
        }),
    };
  }

  static async createClass(
    teacherUserId: string,
    input: { name: string; description?: string; gradeLevel?: string }
  ) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const joinCode = await this.generateUniqueJoinCode();

    const created = await TeacherClass.create({
      teacherId: teacher._id,
      name: input.name,
      description: input.description || '',
      gradeLevel: input.gradeLevel || 'All Ages',
      joinCode,
      studentIds: [],
      isActive: true,
    });

    await TeacherProfile.updateOne(
      { _id: teacher._id },
      { $addToSet: { classes: created._id } }
    );

    return {
      id: created._id.toString(),
      name: created.name,
      description: created.description,
      gradeLevel: created.gradeLevel,
      joinCode: created.joinCode,
      isActive: created.isActive,
      studentCount: 0,
      createdAt: created.createdAt.toISOString(),
    };
  }

  static async listClasses(teacherUserId: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const classes = await TeacherClass.find({ teacherId: teacher._id })
      .sort({ isActive: -1, createdAt: -1 })
      .lean();

    const classIds = classes.map((c) => c._id);
    const assignmentCounts = classIds.length
      ? await TeacherAssignment.aggregate([
          { $match: { classId: { $in: classIds }, status: 'ACTIVE' } },
          { $group: { _id: '$classId', count: { $sum: 1 } } },
        ])
      : [];
    const assignmentCountMap = new Map(
      assignmentCounts.map((r) => [r._id.toString(), Number(r.count || 0)])
    );

    return classes.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      description: c.description,
      gradeLevel: c.gradeLevel,
      joinCode: c.joinCode,
      isActive: c.isActive,
      studentCount: c.studentIds.length,
      assignmentCount: assignmentCountMap.get(c._id.toString()) || 0,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  static async getClassDetail(teacherUserId: string, classId: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const cls = await this.assertOwnedClass(teacher._id, classId);

    const [students, assignments, memberships] = await Promise.all([
      cls.studentIds.length > 0
        ? StudentProfile.find({ _id: { $in: cls.studentIds } })
            .select(
              '_id userId displayName avatar chessRating xp level currentStreak longestStreak lastActiveDate gamesPlayed gamesWon gamesLost gamesDrawn puzzlesSolved'
            )
            .lean()
        : Promise.resolve([]),
      TeacherAssignment.find({ classId: cls._id })
        .sort({ status: 1, publishedAt: -1 })
        .populate('lessonId', 'title category difficulty xpReward')
        .populate('puzzleId', 'title theme difficulty xpReward')
        .lean(),
      ClassMembership.find({ classId: cls._id })
        .select('studentId joinedAt addedBy')
        .lean(),
    ]);

    const userIds = students.map((s) => s.userId);
    const studentProfileIds = students.map((s) => s._id);

    const [users, lessonCompletedAgg, puzzleAgg, { lessonProgressMap, puzzleAttemptMap }, recentActivity] =
      await Promise.all([
        userIds.length > 0
          ? User.find({ _id: { $in: userIds } }).select('_id username').lean()
          : Promise.resolve([]),
        studentProfileIds.length > 0
          ? StudentLessonProgress.aggregate([
              { $match: { studentId: { $in: studentProfileIds }, isCompleted: true } },
              { $group: { _id: '$studentId', count: { $sum: 1 } } },
            ])
          : Promise.resolve([]),
        studentProfileIds.length > 0
          ? PuzzleAttempt.aggregate([
              { $match: { studentId: { $in: studentProfileIds } } },
              {
                $group: {
                  _id: '$studentId',
                  totalAttempts: { $sum: 1 },
                  solvedAttempts: { $sum: { $cond: ['$solved', 1, 0] } },
                },
              },
            ])
          : Promise.resolve([]),
        buildAssignmentProgressMaps(studentProfileIds, assignments),
        ActivityService.getStudentActivityFeed(
          students.map((s) => ({
            _id: s._id,
            userId: s.userId,
            displayName: s.displayName,
          })),
          15
        ),
      ]);

    const usernameByUserId = new Map(users.map((u) => [u._id.toString(), u.username]));
    const membershipMap = new Map(memberships.map((m) => [m.studentId.toString(), m]));
    const lessonsCompletedMap = new Map(
      lessonCompletedAgg.map((r) => [r._id.toString(), Number(r.count || 0)])
    );
    const puzzleStatsMap = new Map(
      puzzleAgg.map((r) => [
        r._id.toString(),
        {
          totalAttempts: Number(r.totalAttempts || 0),
          solvedAttempts: Number(r.solvedAttempts || 0),
        },
      ])
    );

    const roster = students
      .map((s) => {
        const sid = s._id.toString();
        const mem = membershipMap.get(sid);
        const pStats = puzzleStatsMap.get(sid);
        const winRate =
          s.gamesPlayed > 0 ? Math.round((s.gamesWon / s.gamesPlayed) * 100) : 0;
        const puzzleAccuracy =
          pStats && pStats.totalAttempts > 0
            ? Math.round((pStats.solvedAttempts / pStats.totalAttempts) * 100)
            : 0;

        return {
          id: sid,
          username: usernameByUserId.get(s.userId.toString()) || '',
          displayName: s.displayName,
          avatar: s.avatar,
          rating: s.chessRating,
          xp: s.xp,
          level: s.level,
          currentStreak: s.currentStreak,
          lessonsCompleted: lessonsCompletedMap.get(sid) || 0,
          puzzlesSolved: s.puzzlesSolved,
          puzzleAccuracy,
          gamesPlayed: s.gamesPlayed,
          winRate,
          lastActiveDate: s.lastActiveDate ? s.lastActiveDate.toISOString() : null,
          joinedAt: mem?.joinedAt ? mem.joinedAt.toISOString() : null,
        };
      })
      .sort((a, b) => b.xp - a.xp);

    const assignmentSummaries = assignments.map((a) => {
      const targetId = getTargetId(a);
      let completedCount = 0;
      let inProgressCount = 0;
      let overdueCount = 0;
      let assignedCount = 0;

      const studentStatuses = roster.map((st) => {
        const status = deriveAssignmentStatus(
          {
            contentType: a.contentType,
            lessonId: a.contentType === 'LESSON' ? targetId : null,
            puzzleId: a.contentType === 'PUZZLE' ? targetId : null,
            dueAt: a.dueAt,
          },
          st.id,
          lessonProgressMap,
          puzzleAttemptMap
        );

        if (status === 'COMPLETED') completedCount++;
        else if (status === 'IN_PROGRESS') inProgressCount++;
        else if (status === 'OVERDUE') overdueCount++;
        else assignedCount++;

        return {
          studentId: st.id,
          displayName: st.displayName,
          status,
        };
      });

      const lesson = a.lessonId as unknown as {
        _id: Types.ObjectId;
        title: string;
        category: string;
        difficulty: string;
      } | null;
      const puzzle = a.puzzleId as unknown as {
        _id: Types.ObjectId;
        title: string;
        theme: string;
        difficulty: number;
      } | null;

      return {
        id: a._id.toString(),
        classId: a.classId.toString(),
        contentType: a.contentType,
        title: a.title,
        description: a.description,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        publishedAt: a.publishedAt.toISOString(),
        status: a.status,
        targetTitle: lesson?.title || puzzle?.title || a.title,
        targetMeta:
          a.contentType === 'LESSON'
            ? lesson
              ? `${lesson.category} • ${lesson.difficulty}`
              : 'Lesson'
            : puzzle
              ? `${puzzle.theme} • ${puzzle.difficulty}`
              : 'Puzzle',
        totalStudents: roster.length,
        completedCount,
        inProgressCount,
        overdueCount,
        assignedCount,
        completionRate:
          roster.length > 0 ? Math.round((completedCount / roster.length) * 100) : 0,
        studentStatuses,
      };
    });

    const avgRating = roster.length
      ? Math.round(roster.reduce((sum, s) => sum + s.rating, 0) / roster.length)
      : 0;
    const avgXp = roster.length
      ? Math.round(roster.reduce((sum, s) => sum + s.xp, 0) / roster.length)
      : 0;

    return {
      class: {
        id: cls._id.toString(),
        name: cls.name,
        description: cls.description,
        gradeLevel: cls.gradeLevel,
        joinCode: cls.joinCode,
        isActive: cls.isActive,
        studentCount: roster.length,
        avgRating,
        avgXp,
        createdAt: cls.createdAt.toISOString(),
      },
      roster,
      assignments: assignmentSummaries,
      recentActivity,
    };
  }

  static async updateClass(
    teacherUserId: string,
    classId: string,
    input: {
      name?: string;
      description?: string;
      gradeLevel?: string;
      isActive?: boolean;
      regenerateJoinCode?: boolean;
    }
  ) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const cls = await this.assertOwnedClass(teacher._id, classId);

    if (input.name !== undefined) cls.name = input.name;
    if (input.description !== undefined) cls.description = input.description;
    if (input.gradeLevel !== undefined) cls.gradeLevel = input.gradeLevel;
    if (input.isActive !== undefined) cls.isActive = input.isActive;
    if (input.regenerateJoinCode) {
      cls.joinCode = await this.generateUniqueJoinCode();
    }

    await cls.save();

    return {
      id: cls._id.toString(),
      name: cls.name,
      description: cls.description,
      gradeLevel: cls.gradeLevel,
      joinCode: cls.joinCode,
      isActive: cls.isActive,
      studentCount: cls.studentIds.length,
      updatedAt: cls.updatedAt.toISOString(),
    };
  }

  static async archiveClass(teacherUserId: string, classId: string) {
    return this.updateClass(teacherUserId, classId, { isActive: false });
  }

  static async addStudentToClass(
    teacherUserId: string,
    classId: string,
    input: { studentId?: string; username?: string }
  ) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const cls = await this.assertOwnedClass(teacher._id, classId);

    if (!cls.isActive) {
      throw createHttpError(400, 'Cannot add students to an archived class');
    }

    let student = null;
    if (input.studentId) {
      const sid = assertValidObjectId(input.studentId, 'student ID');
      student = await StudentProfile.findById(sid).select(
        '_id userId displayName avatar chessRating xp level currentStreak puzzlesSolved gamesPlayed gamesWon'
      );
      if (!student) {
        student = await StudentProfile.findOne({ userId: sid }).select(
          '_id userId displayName avatar chessRating xp level currentStreak puzzlesSolved gamesPlayed gamesWon'
        );
      }
    } else if (input.username) {
      const user = await User.findOne({
        username: input.username.trim().toLowerCase(),
        role: 'STUDENT',
      })
        .select('_id username')
        .lean();
      if (user) {
        student = await StudentProfile.findOne({ userId: user._id }).select(
          '_id userId displayName avatar chessRating xp level currentStreak puzzlesSolved gamesPlayed gamesWon'
        );
      }
    }

    if (!student) {
      throw createHttpError(404, 'Student account not found');
    }

    try {
      await ClassMembership.create({
        classId: cls._id,
        studentId: student._id,
        addedBy: 'TEACHER',
      });
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000
      ) {
        throw createHttpError(409, 'Student is already enrolled in this class');
      }
      throw err;
    }

    await TeacherClass.updateOne(
      { _id: cls._id },
      { $addToSet: { studentIds: student._id } }
    );

    const user = await User.findById(student.userId).select('username').lean();

    return {
      id: student._id.toString(),
      username: user?.username || '',
      displayName: student.displayName,
      avatar: student.avatar,
      rating: student.chessRating,
      xp: student.xp,
      level: student.level,
    };
  }

  static async removeStudentFromClass(
    teacherUserId: string,
    classId: string,
    studentId: string
  ) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const cls = await this.assertOwnedClass(teacher._id, classId);
    const sid = assertValidObjectId(studentId, 'student ID');

    const [delResult, pullResult] = await Promise.all([
      ClassMembership.deleteOne({ classId: cls._id, studentId: sid }),
      TeacherClass.updateOne({ _id: cls._id }, { $pull: { studentIds: sid } }),
    ]);

    if (delResult.deletedCount === 0 && pullResult.modifiedCount === 0) {
      throw createHttpError(404, 'Student is not enrolled in this class');
    }

    return { removedStudentId: sid.toString(), classId: cls._id.toString() };
  }

  /**
   * View individual student educational progress ONLY if student belongs to
   * at least one class owned by the authenticated teacher.
   */
  static async getStudentDetail(teacherUserId: string, studentId: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const sid = assertValidObjectId(studentId, 'student ID');

    const ownedClassesWithStudent = await TeacherClass.find({
      teacherId: teacher._id,
      studentIds: sid,
    })
      .select('_id name gradeLevel isActive')
      .lean();

    const student = await StudentProfile.findById(sid).select(
      '-parentLinkCode -parentUserId'
    );
    if (!student) {
      throw createHttpError(404, 'Student not found');
    }

    if (ownedClassesWithStudent.length === 0) {
      throw createHttpError(
        403,
        'Access denied: Student is not enrolled in any of your classes'
      );
    }

    const ownedClassIds = ownedClassesWithStudent.map((c) => c._id);
    const classNameMap = new Map(ownedClassesWithStudent.map((c) => [c._id.toString(), c.name]));

    const [safeDetail, assignments] = await Promise.all([
      ActivityService.buildSafeStudentDetail(student),
      TeacherAssignment.find({ classId: { $in: ownedClassIds } })
        .sort({ publishedAt: -1 })
        .populate('lessonId', 'title category difficulty')
        .populate('puzzleId', 'title theme difficulty')
        .lean(),
    ]);

    const { lessonProgressMap, puzzleAttemptMap } = await buildAssignmentProgressMaps(
      [sid],
      assignments
    );

    const assignmentStatuses = assignments.map((a) => {
      const targetId = getTargetId(a);
      const status = deriveAssignmentStatus(
        {
          contentType: a.contentType,
          lessonId: a.contentType === 'LESSON' ? targetId : null,
          puzzleId: a.contentType === 'PUZZLE' ? targetId : null,
          dueAt: a.dueAt,
        },
        sid.toString(),
        lessonProgressMap,
        puzzleAttemptMap
      );
      return {
        id: a._id.toString(),
        classId: a.classId.toString(),
        className: classNameMap.get(a.classId.toString()) || 'Class',
        title: a.title,
        contentType: a.contentType,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        assignmentStatus: a.status,
        studentStatus: status,
      };
    });

    return {
      ...safeDetail,
      enrolledClasses: ownedClassesWithStudent.map((c) => ({
        id: c._id.toString(),
        name: c.name,
        gradeLevel: c.gradeLevel,
        isActive: c.isActive,
      })),
      assignments: assignmentStatuses,
    };
  }

  static async getCurriculumOptions() {
    const [lessons, puzzles] = await Promise.all([
      Lesson.find({ isPublished: true })
        .sort({ order: 1 })
        .select('_id title category difficulty order xpReward')
        .lean(),
      Puzzle.find({ isPublished: true })
        .sort({ order: 1, difficulty: 1 })
        .select('_id title theme difficulty xpReward')
        .lean(),
    ]);

    return {
      lessons: lessons.map((l) => ({
        id: l._id.toString(),
        title: l.title,
        category: l.category,
        difficulty: l.difficulty,
        order: l.order,
        xpReward: l.xpReward,
      })),
      puzzles: puzzles.map((p) => ({
        id: p._id.toString(),
        title: p.title,
        theme: p.theme,
        difficulty: p.difficulty,
        xpReward: p.xpReward,
      })),
    };
  }

  static async createAssignment(
    teacherUserId: string,
    input: {
      classId: string;
      contentType: 'LESSON' | 'PUZZLE';
      lessonId?: string | null;
      puzzleId?: string | null;
      title?: string;
      description?: string;
      dueAt?: string | null;
    }
  ) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const cls = await this.assertOwnedClass(teacher._id, input.classId);

    if (!cls.isActive) {
      throw createHttpError(400, 'Cannot assign work to an archived class');
    }

    let resolvedTitle = input.title?.trim() || '';
    let lessonObjId: Types.ObjectId | null = null;
    let puzzleObjId: Types.ObjectId | null = null;

    if (input.contentType === 'LESSON') {
      if (!input.lessonId) {
        throw createHttpError(400, 'lessonId is required for LESSON assignments');
      }
      lessonObjId = assertValidObjectId(input.lessonId, 'lesson ID');
      const lesson = await Lesson.findOne({ _id: lessonObjId, isPublished: true })
        .select('_id title')
        .lean();
      if (!lesson) {
        throw createHttpError(404, 'Published lesson not found');
      }
      if (!resolvedTitle) resolvedTitle = lesson.title;
    } else {
      if (!input.puzzleId) {
        throw createHttpError(400, 'puzzleId is required for PUZZLE assignments');
      }
      puzzleObjId = assertValidObjectId(input.puzzleId, 'puzzle ID');
      const puzzle = await Puzzle.findOne({ _id: puzzleObjId, isPublished: true })
        .select('_id title')
        .lean();
      if (!puzzle) {
        throw createHttpError(404, 'Published puzzle not found');
      }
      if (!resolvedTitle) resolvedTitle = puzzle.title;
    }

    let dueDate: Date | null = null;
    if (input.dueAt) {
      dueDate = new Date(input.dueAt);
      if (Number.isNaN(dueDate.getTime())) {
        throw createHttpError(400, 'Invalid due date');
      }
    }

    const assignment = await TeacherAssignment.create({
      teacherId: teacher._id,
      classId: cls._id,
      contentType: input.contentType,
      lessonId: lessonObjId,
      puzzleId: puzzleObjId,
      title: resolvedTitle,
      description: input.description || '',
      dueAt: dueDate,
      publishedAt: new Date(),
      status: 'ACTIVE',
    });

    return {
      id: assignment._id.toString(),
      classId: cls._id.toString(),
      className: cls.name,
      contentType: assignment.contentType,
      lessonId: lessonObjId ? lessonObjId.toString() : null,
      puzzleId: puzzleObjId ? puzzleObjId.toString() : null,
      title: assignment.title,
      description: assignment.description,
      dueAt: assignment.dueAt ? assignment.dueAt.toISOString() : null,
      publishedAt: assignment.publishedAt.toISOString(),
      status: assignment.status,
    };
  }

  static async listAssignments(teacherUserId: string, classIdFilter?: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);

    const query: Record<string, unknown> = { teacherId: teacher._id };
    if (classIdFilter) {
      const cls = await this.assertOwnedClass(teacher._id, classIdFilter);
      query.classId = cls._id;
    }

    const assignments = await TeacherAssignment.find(query)
      .sort({ status: 1, publishedAt: -1 })
      .populate('classId', 'name gradeLevel studentIds')
      .populate('lessonId', 'title category difficulty')
      .populate('puzzleId', 'title theme difficulty')
      .lean();

    const allStudentIdsMap = new Map<string, Types.ObjectId>();
    for (const a of assignments) {
      const cls = a.classId as unknown as { studentIds?: Types.ObjectId[] } | null;
      for (const sid of cls?.studentIds || []) {
        allStudentIdsMap.set(sid.toString(), sid);
      }
    }

    const { lessonProgressMap, puzzleAttemptMap } = await buildAssignmentProgressMaps(
      Array.from(allStudentIdsMap.values()),
      assignments
    );

    return assignments.map((a) => {
      const cls = a.classId as unknown as {
        _id: Types.ObjectId;
        name: string;
        gradeLevel: string;
        studentIds: Types.ObjectId[];
      } | null;
      const targetId = getTargetId(a);
      const classStudentIds = cls?.studentIds || [];
      let completedCount = 0;

      for (const sid of classStudentIds) {
        const stStatus = deriveAssignmentStatus(
          {
            contentType: a.contentType,
            lessonId: a.contentType === 'LESSON' ? targetId : null,
            puzzleId: a.contentType === 'PUZZLE' ? targetId : null,
            dueAt: a.dueAt,
          },
          sid.toString(),
          lessonProgressMap,
          puzzleAttemptMap
        );
        if (stStatus === 'COMPLETED') completedCount++;
      }

      return {
        id: a._id.toString(),
        classId: cls?._id.toString() || a.classId.toString(),
        className: cls?.name || 'Class',
        contentType: a.contentType,
        title: a.title,
        description: a.description,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        publishedAt: a.publishedAt.toISOString(),
        status: a.status,
        totalStudents: classStudentIds.length,
        completedCount,
        completionRate:
          classStudentIds.length > 0
            ? Math.round((completedCount / classStudentIds.length) * 100)
            : 0,
      };
    });
  }

  static async getAssignmentDetail(teacherUserId: string, assignmentId: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const aid = assertValidObjectId(assignmentId, 'assignment ID');

    const assignment = await TeacherAssignment.findById(aid)
      .populate('classId', 'name gradeLevel studentIds')
      .populate('lessonId', 'title category difficulty xpReward')
      .populate('puzzleId', 'title theme difficulty xpReward')
      .lean();

    if (!assignment) {
      throw createHttpError(404, 'Assignment not found');
    }
    if (assignment.teacherId.toString() !== teacher._id.toString()) {
      throw createHttpError(403, 'You do not have permission to access this assignment');
    }

    const cls = assignment.classId as unknown as {
      _id: Types.ObjectId;
      name: string;
      gradeLevel: string;
      studentIds: Types.ObjectId[];
    };
    const classStudentIds = cls?.studentIds || [];

    const [students, { lessonProgressMap, puzzleAttemptMap }] = await Promise.all([
      classStudentIds.length > 0
        ? StudentProfile.find({ _id: { $in: classStudentIds } })
            .select('_id displayName avatar chessRating level')
            .lean()
        : Promise.resolve([]),
      buildAssignmentProgressMaps(classStudentIds, [assignment]),
    ]);

    const targetId = getTargetId(assignment);

    const studentProgress = students.map((st) => {
      const derivedStatus = deriveAssignmentStatus(
        {
          contentType: assignment.contentType,
          lessonId: assignment.contentType === 'LESSON' ? targetId : null,
          puzzleId: assignment.contentType === 'PUZZLE' ? targetId : null,
          dueAt: assignment.dueAt,
        },
        st._id.toString(),
        lessonProgressMap,
        puzzleAttemptMap
      );
      return {
        studentId: st._id.toString(),
        displayName: st.displayName,
        avatar: st.avatar,
        rating: st.chessRating,
        level: st.level,
        status: derivedStatus,
      };
    });

    const completedCount = studentProgress.filter((s) => s.status === 'COMPLETED').length;

    return {
      assignment: {
        id: assignment._id.toString(),
        classId: cls._id.toString(),
        className: cls.name,
        contentType: assignment.contentType,
        lessonId: assignment.lessonId
          ? (assignment.lessonId as unknown as { _id: Types.ObjectId })._id.toString()
          : null,
        puzzleId: assignment.puzzleId
          ? (assignment.puzzleId as unknown as { _id: Types.ObjectId })._id.toString()
          : null,
        title: assignment.title,
        description: assignment.description,
        dueAt: assignment.dueAt ? assignment.dueAt.toISOString() : null,
        publishedAt: assignment.publishedAt.toISOString(),
        status: assignment.status,
      },
      summary: {
        totalStudents: studentProgress.length,
        completedCount,
        completionRate:
          studentProgress.length > 0
            ? Math.round((completedCount / studentProgress.length) * 100)
            : 0,
      },
      studentProgress,
    };
  }

  static async updateAssignment(
    teacherUserId: string,
    assignmentId: string,
    input: {
      title?: string;
      description?: string;
      dueAt?: string | null;
      status?: 'ACTIVE' | 'ARCHIVED';
    }
  ) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const aid = assertValidObjectId(assignmentId, 'assignment ID');

    const assignment = await TeacherAssignment.findById(aid);
    if (!assignment) {
      throw createHttpError(404, 'Assignment not found');
    }
    if (assignment.teacherId.toString() !== teacher._id.toString()) {
      throw createHttpError(403, 'You do not have permission to update this assignment');
    }

    if (input.title !== undefined) assignment.title = input.title;
    if (input.description !== undefined) assignment.description = input.description;
    if (input.status !== undefined) assignment.status = input.status;
    if (input.dueAt !== undefined) {
      if (input.dueAt === null) {
        assignment.dueAt = null;
      } else {
        const parsed = new Date(input.dueAt);
        if (Number.isNaN(parsed.getTime())) {
          throw createHttpError(400, 'Invalid due date');
        }
        assignment.dueAt = parsed;
      }
    }

    await assignment.save();

    return {
      id: assignment._id.toString(),
      classId: assignment.classId.toString(),
      title: assignment.title,
      description: assignment.description,
      dueAt: assignment.dueAt ? assignment.dueAt.toISOString() : null,
      status: assignment.status,
      updatedAt: assignment.updatedAt.toISOString(),
    };
  }

  static async deleteAssignment(teacherUserId: string, assignmentId: string) {
    const teacher = await this.resolveTeacherProfile(teacherUserId);
    const aid = assertValidObjectId(assignmentId, 'assignment ID');

    const assignment = await TeacherAssignment.findById(aid);
    if (!assignment) {
      throw createHttpError(404, 'Assignment not found');
    }
    if (assignment.teacherId.toString() !== teacher._id.toString()) {
      throw createHttpError(403, 'You do not have permission to delete this assignment');
    }

    await TeacherAssignment.deleteOne({ _id: assignment._id });
    return { deletedAssignmentId: assignment._id.toString() };
  }

  // =========================================================================
  // STUDENT CLASS & ASSIGNMENT OPERATIONS
  // =========================================================================

  static async joinClassByCode(studentUserId: string, joinCode: string) {
    const student = await StudentProfile.findOne({
      userId: new Types.ObjectId(studentUserId),
    });
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    const normalizedCode = joinCode.trim().toUpperCase();
    const cls = await TeacherClass.findOne({ joinCode: normalizedCode }).populate(
      'teacherId',
      'displayName title'
    );

    if (!cls) {
      throw createHttpError(404, 'Invalid class join code');
    }
    if (!cls.isActive) {
      throw createHttpError(400, 'This class is archived and no longer accepting new students');
    }

    try {
      await ClassMembership.create({
        classId: cls._id,
        studentId: student._id,
        addedBy: 'JOIN_CODE',
      });
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: number }).code === 11000
      ) {
        throw createHttpError(409, 'You are already enrolled in this class');
      }
      throw err;
    }

    await TeacherClass.updateOne(
      { _id: cls._id },
      { $addToSet: { studentIds: student._id } }
    );

    const teacher = cls.teacherId as unknown as {
      displayName?: string;
      title?: string;
    } | null;

    return {
      classId: cls._id.toString(),
      name: cls.name,
      description: cls.description,
      gradeLevel: cls.gradeLevel,
      joinCode: cls.joinCode,
      teacherName: teacher?.displayName || 'Coach',
      teacherTitle: teacher?.title || 'Chess Coach',
    };
  }

  static async leaveClass(studentUserId: string, classId: string) {
    const student = await StudentProfile.findOne({
      userId: new Types.ObjectId(studentUserId),
    });
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }
    const cid = assertValidObjectId(classId, 'class ID');

    const [delRes, pullRes] = await Promise.all([
      ClassMembership.deleteOne({ classId: cid, studentId: student._id }),
      TeacherClass.updateOne({ _id: cid }, { $pull: { studentIds: student._id } }),
    ]);

    if (delRes.deletedCount === 0 && pullRes.modifiedCount === 0) {
      throw createHttpError(404, 'You are not a member of this class');
    }

    return { leftClassId: cid.toString() };
  }

  static async getStudentClasses(studentUserId: string) {
    const student = await StudentProfile.findOne({
      userId: new Types.ObjectId(studentUserId),
    });
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    const classes = await TeacherClass.find({
      studentIds: student._id,
      isActive: true,
    })
      .sort({ createdAt: -1 })
      .populate('teacherId', 'displayName title')
      .lean();

    const classIds = classes.map((c) => c._id);
    const assignmentCounts = classIds.length
      ? await TeacherAssignment.aggregate([
          { $match: { classId: { $in: classIds }, status: 'ACTIVE' } },
          { $group: { _id: '$classId', count: { $sum: 1 } } },
        ])
      : [];
    const countMap = new Map(
      assignmentCounts.map((r) => [r._id.toString(), Number(r.count || 0)])
    );

    return classes.map((c) => {
      const teacher = c.teacherId as unknown as {
        displayName?: string;
        title?: string;
      } | null;
      return {
        id: c._id.toString(),
        name: c.name,
        description: c.description,
        gradeLevel: c.gradeLevel,
        joinCode: c.joinCode,
        teacherName: teacher?.displayName || 'Coach',
        teacherTitle: teacher?.title || 'Chess Coach',
        studentCount: c.studentIds.length,
        activeAssignmentsCount: countMap.get(c._id.toString()) || 0,
      };
    });
  }

  static async getStudentAssignments(studentUserId: string) {
    const student = await StudentProfile.findOne({
      userId: new Types.ObjectId(studentUserId),
    });
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    const classes = await TeacherClass.find({
      studentIds: student._id,
      isActive: true,
    })
      .select('_id name gradeLevel')
      .lean();

    if (classes.length === 0) {
      return [];
    }

    const classIds = classes.map((c) => c._id);
    const classNameMap = new Map(classes.map((c) => [c._id.toString(), c.name]));

    const assignments = await TeacherAssignment.find({
      classId: { $in: classIds },
      status: 'ACTIVE',
    })
      .sort({ dueAt: 1, publishedAt: -1 })
      .populate('lessonId', 'title category difficulty xpReward')
      .populate('puzzleId', 'title theme difficulty xpReward')
      .lean();

    const { lessonProgressMap, puzzleAttemptMap } = await buildAssignmentProgressMaps(
      [student._id],
      assignments
    );

    return assignments.map((a) => {
      const targetId = getTargetId(a);
      const status = deriveAssignmentStatus(
        {
          contentType: a.contentType,
          lessonId: a.contentType === 'LESSON' ? targetId : null,
          puzzleId: a.contentType === 'PUZZLE' ? targetId : null,
          dueAt: a.dueAt,
        },
        student._id.toString(),
        lessonProgressMap,
        puzzleAttemptMap
      );

      const lesson = a.lessonId as unknown as {
        _id: Types.ObjectId;
        title: string;
        category: string;
        difficulty: string;
        xpReward: number;
      } | null;
      const puzzle = a.puzzleId as unknown as {
        _id: Types.ObjectId;
        title: string;
        theme: string;
        difficulty: number;
        xpReward: number;
      } | null;

      return {
        id: a._id.toString(),
        classId: a.classId.toString(),
        className: classNameMap.get(a.classId.toString()) || 'Class',
        contentType: a.contentType,
        lessonId: lesson?._id.toString() || null,
        puzzleId: puzzle?._id.toString() || null,
        title: a.title,
        description: a.description,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        publishedAt: a.publishedAt.toISOString(),
        status,
        targetTitle: lesson?.title || puzzle?.title || a.title,
        xpReward: lesson?.xpReward || puzzle?.xpReward || 0,
        actionHref:
          a.contentType === 'LESSON' && lesson
            ? `/learn/${lesson._id.toString()}`
            : `/puzzles`,
      };
    });
  }
}
