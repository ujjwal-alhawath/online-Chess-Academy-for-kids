import { Types } from 'mongoose';
import {
  IParentProfile,
  ParentProfile,
  PuzzleAttempt,
  StudentLessonProgress,
  StudentProfile,
  TournamentParticipant,
} from '../models';
import { ActivityService, createHttpError } from './activity.service';

function assertValidObjectId(id: string, label: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw createHttpError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(id);
}

/**
 * Remove teacher-only ML probability internals before returning student details to parents.
 */
function sanitizeStudentDetailForParent<T extends { adaptive?: Record<string, unknown> } | null>(
  detail: T
): T {
  if (!detail || !detail.adaptive) return detail;
  const safeAdaptive = { ...detail.adaptive };
  delete safeAdaptive.mlLearningRisk;
  return {
    ...detail,
    adaptive: safeAdaptive,
  };
}

export class ParentService {
  private static async resolveParentProfile(userId: string): Promise<IParentProfile> {
    const profile = await ParentProfile.findOne({ userId: new Types.ObjectId(userId) });
    if (!profile) {
      throw createHttpError(404, 'Parent profile not found');
    }
    return profile;
  }

  private static assertLinkedChild(parent: IParentProfile, studentId: string): Types.ObjectId {
    const sid = assertValidObjectId(studentId, 'student ID');
    const isLinked = parent.linkedStudentIds.some((id) => id.toString() === sid.toString());
    if (!isLinked) {
      throw createHttpError(
        403,
        'Access denied: This student is not linked to your parent account'
      );
    }
    return sid;
  }

  /**
   * List safely formatted summaries of all linked children for this parent.
   */
  static async getLinkedChildren(parentUserId: string) {
    const parent = await this.resolveParentProfile(parentUserId);
    const linkedIds = parent.linkedStudentIds;

    if (linkedIds.length === 0) {
      return [];
    }

    const [children, lessonsAgg, puzzlesAgg, tournamentAgg] = await Promise.all([
      StudentProfile.find({ _id: { $in: linkedIds } })
        .select(
          '_id userId displayName avatar chessRating xp level currentStreak longestStreak lastActiveDate gamesPlayed gamesWon gamesLost gamesDrawn puzzlesSolved'
        )
        .lean(),
      StudentLessonProgress.aggregate([
        { $match: { studentId: { $in: linkedIds }, isCompleted: true } },
        { $group: { _id: '$studentId', count: { $sum: 1 } } },
      ]),
      PuzzleAttempt.aggregate([
        { $match: { studentId: { $in: linkedIds } } },
        {
          $group: {
            _id: '$studentId',
            totalAttempts: { $sum: 1 },
            solvedAttempts: { $sum: { $cond: ['$solved', 1, 0] } },
          },
        },
      ]),
      TournamentParticipant.aggregate([
        { $match: { studentId: { $in: linkedIds } } },
        { $group: { _id: '$studentId', count: { $sum: 1 } } },
      ]),
    ]);

    const lessonsMap = new Map(lessonsAgg.map((r) => [r._id.toString(), Number(r.count || 0)]));
    const puzzleMap = new Map(
      puzzlesAgg.map((r) => [
        r._id.toString(),
        {
          totalAttempts: Number(r.totalAttempts || 0),
          solvedAttempts: Number(r.solvedAttempts || 0),
        },
      ])
    );
    const tournamentMap = new Map(
      tournamentAgg.map((r) => [r._id.toString(), Number(r.count || 0)])
    );

    return children.map((c) => {
      const cid = c._id.toString();
      const pStats = puzzleMap.get(cid);
      const winRate =
        c.gamesPlayed > 0 ? Math.round((c.gamesWon / c.gamesPlayed) * 100) : 0;
      const puzzleAccuracy =
        pStats && pStats.totalAttempts > 0
          ? Math.round((pStats.solvedAttempts / pStats.totalAttempts) * 100)
          : 0;

      return {
        id: cid,
        displayName: c.displayName,
        avatar: c.avatar,
        rating: c.chessRating,
        xp: c.xp,
        level: c.level,
        streak: {
          current: c.currentStreak,
          longest: c.longestStreak,
          lastActiveDate: c.lastActiveDate ? c.lastActiveDate.toISOString() : null,
        },
        lessonsCompleted: lessonsMap.get(cid) || 0,
        puzzlesSolved: c.puzzlesSolved,
        puzzleAccuracy,
        gamesPlayed: c.gamesPlayed,
        gamesWon: c.gamesWon,
        winRate,
        tournamentsPlayed: tournamentMap.get(cid) || 0,
      };
    });
  }

  /**
   * Parent overview dashboard combining linked children, safe stats, primary
   * child breakdown, and chronological activity feed across linked children.
   */
  static async getDashboard(parentUserId: string) {
    const parent = await this.resolveParentProfile(parentUserId);
    const children = await this.getLinkedChildren(parentUserId);

    if (parent.linkedStudentIds.length === 0) {
      return {
        parent: {
          id: parent._id.toString(),
          displayName: parent.displayName,
          notificationPreferences: parent.notificationPreferences,
        },
        children: [],
        primaryChildDetail: null,
        recentActivity: [],
      };
    }

    const childProfiles = await StudentProfile.find({
      _id: { $in: parent.linkedStudentIds },
    }).select('-parentLinkCode -parentUserId');

    const [primaryChildDetail, recentActivity] = await Promise.all([
      childProfiles.length > 0
        ? ActivityService.buildSafeStudentDetail(childProfiles[0]).then((d) =>
            sanitizeStudentDetailForParent(d)
          )
        : Promise.resolve(null),
      ActivityService.getStudentActivityFeed(
        childProfiles.map((c) => ({
          _id: c._id,
          userId: c.userId,
          displayName: c.displayName,
        })),
        20
      ),
    ]);

    return {
      parent: {
        id: parent._id.toString(),
        displayName: parent.displayName,
        notificationPreferences: parent.notificationPreferences,
      },
      children,
      primaryChildDetail,
      recentActivity,
    };
  }

  /**
   * Detailed child progress summary protected against IDOR by parent link verification.
   */
  static async getChildDetail(parentUserId: string, studentId: string) {
    const parent = await this.resolveParentProfile(parentUserId);
    const sid = this.assertLinkedChild(parent, studentId);

    const student = await StudentProfile.findById(sid).select(
      '-parentLinkCode -parentUserId'
    );
    if (!student) {
      throw createHttpError(404, 'Student profile not found');
    }

    return ActivityService.buildSafeStudentDetail(student).then((d) =>
      sanitizeStudentDetailForParent(d)
    );
  }

  /**
   * Safely unlink a child from the parent account while preserving the child's
   * profile, learning progress, and parentLinkCode.
   */
  static async unlinkChild(parentUserId: string, studentId: string) {
    const parent = await this.resolveParentProfile(parentUserId);
    const sid = this.assertLinkedChild(parent, studentId);

    await Promise.all([
      ParentProfile.updateOne(
        { _id: parent._id },
        { $pull: { linkedStudentIds: sid } }
      ),
      StudentProfile.updateOne(
        { _id: sid, parentUserId: new Types.ObjectId(parentUserId) },
        { $set: { parentUserId: null } }
      ),
    ]);

    return { unlinkedStudentId: sid.toString() };
  }
}
