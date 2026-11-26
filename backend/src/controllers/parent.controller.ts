import { Request, Response, NextFunction } from 'express';
import { ParentService } from '../services/parent.service';

export class ParentController {
  static async getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await ParentService.getDashboard(req.user!.id);
      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getChildren(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const children = await ParentService.getLinkedChildren(req.user!.id);
      res.status(200).json({
        success: true,
        children,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getChildDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await ParentService.getChildDetail(
        req.user!.id,
        req.params.studentId as string
      );
      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async unlinkChild(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await ParentService.unlinkChild(
        req.user!.id,
        req.params.studentId as string
      );
      res.status(200).json({
        success: true,
        message: 'Child account unlinked successfully',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }
}
