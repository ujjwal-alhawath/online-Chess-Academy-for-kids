import { Request, Response, NextFunction } from 'express';
import { StudentProfile } from '../models';
import { createHttpError } from '../services/activity.service';
import { EngagementService } from '../services/engagement.service';

async function resolveStudentId(userId: string) {
  const student = await StudentProfile.findOne({ userId }).select('_id').lean();
  if (!student) {
    throw createHttpError(404, 'Student profile not found');
  }
  return student._id;
}

export class EngagementController {
  static async submitReflection(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await EngagementService.submitReflection(req.user!.id, req.body);

      res.status(result.duplicatePrevented ? 200 : 201).json({
        success: true,
        message: "Thanks for telling us. We'll use this to personalize your next activity.",
        duplicatePrevented: result.duplicatePrevented,
        reflection: result.reflection,
        engagement: {
          state: result.engagement.state,
          stateLabel: result.engagement.stateLabel,
          childFriendlyMessage: result.engagement.childFriendlyMessage,
          confidence: result.engagement.confidence,
          source: result.engagement.source,
          observedAt: result.engagement.observedAt,
          expiresAt: result.engagement.expiresAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getCurrent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const current = await EngagementService.estimateCurrentEngagement(studentId, {
        persist: true,
        sessionId: 'api-current',
      });

      res.status(200).json({
        success: true,
        engagement: {
          state: current.state,
          stateLabel: current.stateLabel,
          confidence: current.confidence,
          source: current.source,
          reason: current.reason,
          childFriendlyMessage: current.childFriendlyMessage,
          observedAt: current.observedAt,
          expiresAt: current.expiresAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const studentId = await resolveStudentId(req.user!.id);
      const limitRaw = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 20;
      const limit = Number.isFinite(limitRaw) ? limitRaw : 20;

      const data = await EngagementService.getEngagementHistory(studentId, limit);

      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }
}
