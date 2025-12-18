import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { providers } from '../../blockchain/providers.js';
import { prisma } from '../../db/client.js';

export async function healthRoutes(fastify: FastifyInstance): Promise<void> {
  // Basic health check
  fastify.get('/health', async (_request: FastifyRequest, _reply: FastifyReply) => {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  });

  // Detailed health check
  fastify.get('/health/detailed', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const checks: Record<string, { status: string; latency?: number; error?: string }> = {};

    // Database check
    const dbStart = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.database = {
        status: 'ok',
        latency: Date.now() - dbStart,
      };
    } catch (error) {
      checks.database = {
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }

    // Arbitrum RPC check
    const arbStart = Date.now();
    try {
      await providers.getArbitrumBlockNumber();
      checks.arbitrum = {
        status: 'ok',
        latency: Date.now() - arbStart,
      };
    } catch (error) {
      checks.arbitrum = {
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }

    // RMC RPC check
    const rmcStart = Date.now();
    try {
      await providers.getRmcBlockNumber();
      checks.rmc = {
        status: 'ok',
        latency: Date.now() - rmcStart,
      };
    } catch (error) {
      checks.rmc = {
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }

    // Relayer balance check
    try {
      const rmcBalance = await providers.getRelayerBalance('rmc');
      checks.relayerBalance = {
        status: rmcBalance > 0n ? 'ok' : 'warning',
        latency: 0,
      };
    } catch (error) {
      checks.relayerBalance = {
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }

    const allOk = Object.values(checks).every((c) => c.status === 'ok');

    return {
      status: allOk ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      checks,
    };
  });
}
