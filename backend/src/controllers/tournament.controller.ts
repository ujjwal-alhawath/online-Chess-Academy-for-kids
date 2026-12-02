import { Request, Response, NextFunction } from 'express';
import { TournamentService } from '../services/tournament.service';

function getParam(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

export class TournamentController {
  /**
   * GET /api/tournaments
   */
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const status = req.query.status ? String(req.query.status) : undefined;
      const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 20;
      const tournaments = await TournamentService.listTournaments(status, page, limit);
      res.status(200).json({
        success: true,
        tournaments,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments (ADMIN / TEACHER)
   */
  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const tournament = await TournamentService.createTournament({
        userId: req.user.id,
        ...req.body,
      });

      res.status(201).json({
        success: true,
        message: 'Tournament created successfully',
        tournament,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tournaments/:id
   */
  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const id = getParam(req.params.id);
      const details = await TournamentService.getTournamentDetails(id, req.user.id);

      res.status(200).json({
        success: true,
        ...details,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/open-registration (ADMIN / TEACHER)
   */
  static async openRegistration(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const tournament = await TournamentService.openRegistration(id);
      res.status(200).json({
        success: true,
        message: 'Tournament registration opened',
        tournament,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/close-registration (ADMIN / TEACHER)
   */
  static async closeRegistration(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const tournament = await TournamentService.closeRegistration(id);
      res.status(200).json({
        success: true,
        message: 'Tournament registration closed',
        tournament,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/register (STUDENT)
   */
  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const id = getParam(req.params.id);
      const participant = await TournamentService.registerStudent(id, req.user.id);

      res.status(201).json({
        success: true,
        message: 'Registered for tournament successfully',
        participant,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/unregister (STUDENT)
   */
  static async unregister(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const id = getParam(req.params.id);
      await TournamentService.unregisterStudent(id, req.user.id);

      res.status(200).json({
        success: true,
        message: 'Unregistered from tournament successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/start (ADMIN / TEACHER)
   */
  static async start(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const result = await TournamentService.startTournament(id);

      res.status(200).json({
        success: true,
        message: 'Tournament started and bracket generated',
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/cancel (ADMIN / TEACHER)
   */
  static async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const tournament = await TournamentService.cancelTournament(id);

      res.status(200).json({
        success: true,
        message: 'Tournament cancelled',
        tournament,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tournaments/:id/participants
   */
  static async getParticipants(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const participants = await TournamentService.getParticipants(id);

      res.status(200).json({
        success: true,
        participants,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tournaments/:id/bracket
   */
  static async getBracket(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const bracket = await TournamentService.getBracket(id);

      res.status(200).json({
        success: true,
        bracket,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tournaments/:id/matches
   */
  static async getMatches(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const round = req.query.round ? parseInt(String(req.query.round), 10) : undefined;
      const status = req.query.status ? String(req.query.status) : undefined;
      const matches = await TournamentService.getMatches(id, round, status);

      res.status(200).json({
        success: true,
        matches,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tournaments/:id/matches/:matchId/start (STUDENT participant)
   */
  static async startMatchGame(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      const id = getParam(req.params.id);
      const matchId = getParam(req.params.matchId);
      const result = await TournamentService.startMatchGame(id, matchId, req.user.id);

      res.status(200).json({
        success: true,
        message: 'Tournament match ready',
        match: result.match,
        game: result.game,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tournaments/:id/standings
   */
  static async getStandings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = getParam(req.params.id);
      const standings = await TournamentService.getStandings(id);

      res.status(200).json({
        success: true,
        standings,
      });
    } catch (error) {
      next(error);
    }
  }
}
