import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { config } from '../config/env';

const router = Router();

async function probeMlService(): Promise<{
  status: 'healthy' | 'not_ready' | 'unavailable';
  modelReady: boolean;
  modelVersion: string | null;
}> {
  try {
    const mlUrl = (process.env.ML_SERVICE_URL || config.mlServiceUrl).replace(/\/+$/, '');
    const resp = await fetch(`${mlUrl}/health`, {
      signal: AbortSignal.timeout(500),
    });
    if (!resp.ok) {
      return { status: 'unavailable', modelReady: false, modelVersion: null };
    }
    const body = (await resp.json()) as {
      modelReady?: boolean;
      modelVersion?: string | null;
    };
    return {
      status: body.modelReady ? 'healthy' : 'not_ready',
      modelReady: Boolean(body.modelReady),
      modelVersion: body.modelVersion || null,
    };
  } catch {
    return { status: 'unavailable', modelReady: false, modelVersion: null };
  }
}

router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    status: 'alive',
    timestamp: new Date().toISOString(),
  });
});

router.get('/ready', async (_req: Request, res: Response) => {
  const dbReady = mongoose.connection.readyState === 1;
  const mlProbe = await probeMlService();

  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    ready: dbReady,
    database: dbReady ? 'connected' : 'disconnected',
    mlService: mlProbe.status,
    adaptiveFallbackActive: !mlProbe.modelReady,
    timestamp: new Date().toISOString(),
  });
});

router.get('/', async (_req: Request, res: Response) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const mlProbe = await probeMlService();

  // Application remains healthy (HTTP 200) if DB is up, even if ML sidecar is down/not_ready
  const overallStatus = !dbConnected
    ? 'unhealthy'
    : mlProbe.status === 'healthy'
      ? 'healthy'
      : 'healthy_with_ml_fallback';

  res.status(dbConnected ? 200 : 503).json({
    success: dbConnected,
    status: overallStatus,
    message: 'Chess Hero API is running',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
    database: dbConnected ? 'connected' : 'disconnected',
    components: {
      application: {
        status: 'healthy',
        uptimeSeconds: Math.round(process.uptime()),
      },
      database: {
        status: dbConnected ? 'healthy' : 'unhealthy',
      },
      mlService: {
        status: mlProbe.status,
        modelReady: mlProbe.modelReady,
        fallbackActive: !mlProbe.modelReady,
      },
    },
  });
});

export const healthRoutes = router;
