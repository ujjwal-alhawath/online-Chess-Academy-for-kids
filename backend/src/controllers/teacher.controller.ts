import { Request, Response, NextFunction } from 'express';
import { TeacherService } from '../services/teacher.service';

export class TeacherController {
  static async getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await TeacherService.getDashboard(req.user!.id);
      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getCurriculumOptions(
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const data = await TeacherService.getCurriculumOptions();
      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async listClasses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const classes = await TeacherService.listClasses(req.user!.id);
      res.status(200).json({
        success: true,
        classes,
      });
    } catch (error) {
      next(error);
    }
  }

  static async createClass(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const created = await TeacherService.createClass(req.user!.id, req.body);
      res.status(201).json({
        success: true,
        message: 'Class created successfully',
        class: created,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getClassDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await TeacherService.getClassDetail(
        req.user!.id,
        req.params.id as string
      );
      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateClass(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await TeacherService.updateClass(
        req.user!.id,
        req.params.id as string,
        req.body
      );
      res.status(200).json({
        success: true,
        message: 'Class updated successfully',
        class: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  static async archiveClass(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const archived = await TeacherService.archiveClass(
        req.user!.id,
        req.params.id as string
      );
      res.status(200).json({
        success: true,
        message: 'Class archived successfully',
        class: archived,
      });
    } catch (error) {
      next(error);
    }
  }

  static async addStudentToClass(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const student = await TeacherService.addStudentToClass(
        req.user!.id,
        req.params.id as string,
        req.body
      );
      res.status(201).json({
        success: true,
        message: 'Student added to class',
        student,
      });
    } catch (error) {
      next(error);
    }
  }

  static async removeStudentFromClass(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await TeacherService.removeStudentFromClass(
        req.user!.id,
        req.params.id as string,
        req.params.studentId as string
      );
      res.status(200).json({
        success: true,
        message: 'Student removed from class',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getStudentDetail(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const data = await TeacherService.getStudentDetail(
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

  static async listAssignments(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const classId =
        typeof req.query.classId === 'string' ? req.query.classId : undefined;
      const assignments = await TeacherService.listAssignments(req.user!.id, classId);
      res.status(200).json({
        success: true,
        assignments,
      });
    } catch (error) {
      next(error);
    }
  }

  static async createAssignment(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const assignment = await TeacherService.createAssignment(req.user!.id, req.body);
      res.status(201).json({
        success: true,
        message: 'Assignment created successfully',
        assignment,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getAssignmentDetail(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const data = await TeacherService.getAssignmentDetail(
        req.user!.id,
        req.params.id as string
      );
      res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateAssignment(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const assignment = await TeacherService.updateAssignment(
        req.user!.id,
        req.params.id as string,
        req.body
      );
      res.status(200).json({
        success: true,
        message: 'Assignment updated successfully',
        assignment,
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteAssignment(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const result = await TeacherService.deleteAssignment(
        req.user!.id,
        req.params.id as string
      );
      res.status(200).json({
        success: true,
        message: 'Assignment deleted successfully',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getMlMonitoring(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { MLPredictionService } = await import('../services/mlPrediction.service');
      const daysRaw = typeof req.query.days === 'string' ? parseInt(req.query.days, 10) : 30;
      const days = Number.isFinite(daysRaw) ? Math.min(Math.max(1, daysRaw), 90) : 30;
      const monitoring = await MLPredictionService.getMonitoringOverview(days);
      res.status(200).json({
        success: true,
        monitoring,
      });
    } catch (error) {
      next(error);
    }
  }
}
