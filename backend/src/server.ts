import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { assertProductionConfig, config } from './config/env';
import { httpCorsOptions } from './config/cors';
import { connectDatabase, disconnectDatabase } from './config/database';
import { logger } from './utils/logger';
import { requestLogger } from './middleware/requestLogger';
import { healthRoutes } from './routes/health.routes';
import { authRoutes } from './routes/auth.routes';
import { studentRoutes } from './routes/student.routes';
import { gameRoutes } from './routes/game.routes';
import { puzzleRoutes } from './routes/puzzle.routes';
import { lessonRoutes } from './routes/lesson.routes';
import { tournamentRoutes } from './routes/tournament.routes';
import { teacherRoutes } from './routes/teacher.routes';
import { parentRoutes } from './routes/parent.routes';
import { notFoundHandler } from './middleware/notFoundHandler';
import { errorHandler } from './middleware/errorHandler';
import { requireAuth } from './middleware/auth.middleware';
import { requireRole } from './middleware/role.middleware';
import { initSocketServer } from './socket';

const app = express();
const httpServer = http.createServer(app);
const io = initSocketServer(httpServer);

// Disable framework fingerprint and trust reverse proxies
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Production HTTP Security Headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: config.isProduction && !config.allowHttpLocalhost
      ? { maxAge: 31536000, includeSubDomains: true }
      : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// Explicit origin CORS (never wildcard with credentials)
app.use(cors(httpCorsOptions));
app.options('*', cors(httpCorsOptions));

// Cookies & bounded body parsers
app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Structured request correlation & access logs
app.use(requestLogger);

// Normalize req.url if rewritten by proxy
app.use((req, _res, next) => {
  const original =
    (req.headers['x-forwarded-uri'] as string) ||
    (req.headers['x-matched-path'] as string) ||
    req.originalUrl;
  if (original && original.startsWith('/api/') && !req.url.startsWith('/api/')) {
    req.url = original;
  }
  next();
});

// Ensure DB connection for API routes (keep health/root non-blocking)
app.use(async (req, res, next) => {
  if (req.path === '/' || req.path === '/api' || req.path.startsWith('/api/health')) {
    return next();
  }

  try {
    await connectDatabase();
    next();
  } catch (error) {
    logger.error('Database unavailable during request', {
      service: 'chess-hero-db',
      requestId: req.requestId,
      errorType: error instanceof Error ? error.name : 'DbUnavailable',
    });
    res.status(503).json({
      success: false,
      message: 'Database connection is temporarily unavailable.',
      ...(req.requestId ? { requestId: req.requestId } : {}),
    });
  }
});

// Root API indicator
const welcomeHandler = (_req: express.Request, res: express.Response) => {
  res.json({
    name: 'Chess Hero API',
    status: 'online',
    version: '1.0.0',
    health: '/api/health',
  });
};

app.get('/', welcomeHandler);
app.get('/api', welcomeHandler);

// Primary API Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/puzzles', puzzleRoutes);
app.use('/api/lessons', lessonRoutes);
app.use('/api/tournaments', tournamentRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/parent', parentRoutes);

// Test-only RBAC smoke routes disabled in production builds
if (!config.isProduction) {
  app.get(
    '/api/test-protected/teacher-only',
    requireAuth,
    requireRole('TEACHER'),
    (req, res) => {
      res.json({
        success: true,
        message: 'Access granted to Teacher area.',
        user: req.user,
      });
    }
  );

  app.get(
    '/api/test-protected/admin-only',
    requireAuth,
    requireRole('ADMIN'),
    (req, res) => {
      res.json({
        success: true,
        message: 'Access granted to Admin area.',
        user: req.user,
      });
    }
  );
}

// 404 & Centralized Safe Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

export async function startServer() {
  try {
    assertProductionConfig(process.env);
    await connectDatabase();

    const server = httpServer.listen(config.port, () => {
      logger.info('Server listening', {
        service: 'chess-hero-startup',
        port: config.port,
        nodeEnv: config.nodeEnv,
        corsOriginsCount: config.corsOrigins.length,
      });
    });

    let isShuttingDown = false;
    const handleShutdown = async (signal: string) => {
      if (isShuttingDown) return;
      isShuttingDown = true;
      logger.info('Graceful shutdown initiated', { service: 'chess-hero-shutdown', signal });

      const forceExitTimer = setTimeout(() => {
        logger.warn('Forced shutdown timeout reached after 20s', { service: 'chess-hero-shutdown' });
        process.exit(1);
      }, 20000);
      forceExitTimer.unref();

      io.close(async () => {
        server.close(async () => {
          await disconnectDatabase();
          clearTimeout(forceExitTimer);
          process.exit(0);
        });
      });
    };

    process.on('SIGTERM', () => handleShutdown('SIGTERM'));
    process.on('SIGINT', () => handleShutdown('SIGINT'));

    return server;
  } catch (error) {
    logger.error('Fatal server startup failure', {
      service: 'chess-hero-startup',
      errorType: error instanceof Error ? error.name : 'StartupError',
      message: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

export { app, httpServer, io };
export default app;
