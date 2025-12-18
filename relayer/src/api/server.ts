import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { config } from '../config/index.js';
import { createChildLogger } from '../monitoring/logger.js';
import { healthRoutes } from './routes/health.js';
import { statusRoutes } from './routes/status.js';
import { adminRoutes } from './routes/admin.js';
import { statsRoutes } from './routes/stats.js';

const logger = createChildLogger('api-server');

let app: FastifyInstance | null = null;

export async function startApiServer(): Promise<void> {
  app = Fastify({
    logger: false, // We use our own logger
  });

  // Register plugins
  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  // Register routes
  await app.register(healthRoutes, { prefix: '/api' });
  await app.register(statusRoutes, { prefix: '/api' });
  await app.register(adminRoutes, { prefix: '/api/admin' });
  await app.register(statsRoutes, { prefix: '/api/stats' });

  // Start server
  await app.listen({
    port: config.api.port,
    host: config.api.host,
  });

  logger.info({
    port: config.api.port,
    host: config.api.host,
  }, 'API server started');
}

export async function stopApiServer(): Promise<void> {
  if (app) {
    await app.close();
    app = null;
    logger.info('API server stopped');
  }
}
