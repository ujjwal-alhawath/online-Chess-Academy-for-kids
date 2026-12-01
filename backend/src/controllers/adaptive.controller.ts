import { Request, Response, NextFunction } from 'express';
import { StudentProfile } from '../models';
import { SKILL_IDS, SKILL_TAXONOMY } from '../config/skills';
import { createHttpError } from '../services/activity.service';
import { MasteryService } from '../services/mastery.service';
import { RecommendationService } from '../services/recommendation.service';

async function resolveStudentId(userId: string) {
  const student = await StudentProfile.findOne({ userId }).select('_id').lean();
  if (!student) {
    throw createHttpError(404, 'Student profile not found');
  }
  return student._id;
}

/**
 * Strip internal score breakdown weights before returning child-facing DTOs.
 */
function sanitizeStudentRecommendation(
  rec: Awaited<ReturnType<typeof RecommendationService.getRecommendations>>['recommendations'][number]
) {
  return {
    type: rec.type,
    contentId: rec.contentId,
    title: rec.title,
    description: rec.description,
    skill: rec.skill,
    skillName: rec.skillName,
    skills: rec.skills,
    difficulty: rec.difficulty,
    difficultyLabel: rec.difficultyLabel,
    reason: rec.reason,
    childFriendlyReason: rec.childFriendlyReason,
    score: rec.score,
    isReview: rec.isReview,
    isTeacherAssigned: rec.isTeacherAssigned,
    masteryScore: rec.masteryScore,
    actionHref: rec.actionHref,
    mlSupportHint: rec.mlSupportHint || null,
  };
}

export class AdaptiveController {
  static async getNext(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const data = await RecommendationService.getRecommendations(studentId, 1);
      const top = data.recommendations[0] || null;

      res.status(200).json({
        success: true,
        recommendation: top ? sanitizeStudentRecommendation(top) : null,
        adaptation: {
          mode: data.adaptation.mode,
          difficultyLabel: data.adaptation.targetDifficultyLabel,
          reason: data.adaptation.reason,
        },
        engagement: {
          state: data.engagement.state,
          stateLabel: data.engagement.stateLabel,
          childFriendlyMessage: data.engagement.childFriendlyMessage,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getRecommendations(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const limitRaw = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 5;
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, limitRaw), 12) : 5;

      const data = await RecommendationService.getRecommendations(studentId, limit);

      res.status(200).json({
        success: true,
        adaptation: {
          mode: data.adaptation.mode,
          targetDifficulty: data.adaptation.targetDifficulty,
          difficultyLabel: data.adaptation.targetDifficultyLabel,
          reason: data.adaptation.reason,
        },
        engagement: {
          state: data.engagement.state,
          stateLabel: data.engagement.stateLabel,
          childFriendlyMessage: data.engagement.childFriendlyMessage,
        },
        recommendations: data.recommendations.map(sanitizeStudentRecommendation),
      });
    } catch (error) {
      next(error);
    }
  }

  static async getMastery(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const skills = await MasteryService.getStudentMasteryProfile(studentId);
      const practiced = skills.filter((s) => s.evidenceCount > 0);
      const averageMastery = practiced.length
        ? Math.round(practiced.reduce((sum, s) => sum + s.masteryScore, 0) / practiced.length)
        : 50;

      res.status(200).json({
        success: true,
        summary: {
          totalSkills: skills.length,
          evaluatedSkills: practiced.length,
          averageMastery,
        },
        skills,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getWeaknesses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const weaknesses = await MasteryService.detectWeaknesses(studentId, 6);

      res.status(200).json({
        success: true,
        weaknesses,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getLearningPath(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const path = await RecommendationService.getLearningPath(studentId);

      res.status(200).json({
        success: true,
        ...path,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getTaxonomy(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({
        success: true,
        skills: SKILL_IDS.map((id) => SKILL_TAXONOMY[id]),
      });
    } catch (error) {
      next(error);
    }
  }
}
