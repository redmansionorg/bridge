import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { statsAggregator } from '../../services/stats-aggregator.js';

interface DaysQuery {
  days?: number;
}

export async function statsRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * GET /api/stats/dashboard
   * Get dashboard statistics with caching (10 min TTL)
   */
  fastify.get('/dashboard', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const stats = await statsAggregator.getDashboardStats();
    return stats;
  });

  /**
   * GET /api/stats/daily?days=7
   * Get daily statistics for charts
   */
  fastify.get<{ Querystring: DaysQuery }>(
    '/daily',
    async (request: FastifyRequest<{ Querystring: DaysQuery }>, _reply: FastifyReply) => {
      const { days = 7 } = request.query;
      const validDays = Math.min(Math.max(1, Number(days) || 7), 30); // 1-30 days
      const stats = await statsAggregator.getDailyStats(validDays);
      return { days: validDays, data: stats };
    }
  );

  /**
   * POST /api/stats/refresh
   * Force refresh the stats cache (admin only in production)
   */
  fastify.post('/refresh', async (_request: FastifyRequest, _reply: FastifyReply) => {
    await statsAggregator.refreshCache();
    return { success: true, message: 'Cache refreshed' };
  });
}
