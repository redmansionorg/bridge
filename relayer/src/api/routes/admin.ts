import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { depositProcessor } from '../../core/processor/deposit-processor.js';
import { withdrawalProcessor } from '../../core/processor/withdrawal-processor.js';
import { depositRepository } from '../../db/repositories/deposit-repository.js';
import { withdrawalRepository } from '../../db/repositories/withdrawal-repository.js';
import { providers } from '../../blockchain/providers.js';
import { config } from '../../config/index.js';
import { ethers } from 'ethers';

interface RetryParams {
  taskId: string;
}

interface RetryQuery {
  type?: string; // 'deposit' or 'withdrawal'
}

export async function adminRoutes(fastify: FastifyInstance): Promise<void> {
  // Get system stats
  fastify.get('/stats', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const today = new Date();
    const dailyDepositAmount = await depositRepository.getDailyAmount(today);

    // Deposits stats
    const [depositCompleted, depositFailed, depositPending] = await Promise.all([
      depositRepository.countByStatus(['COMPLETED']),
      depositRepository.countByStatus(['FAILED']),
      depositRepository.countByStatus(['PENDING', 'CONFIRMING', 'READY', 'EXECUTING']),
    ]);

    // Withdrawals stats
    const [withdrawalCompleted, withdrawalFailed, withdrawalPending] = await Promise.all([
      withdrawalRepository.countByStatus(['COMPLETED']),
      withdrawalRepository.countByStatus(['FAILED']),
      withdrawalRepository.countByStatus(['PENDING', 'CONFIRMING', 'READY', 'EXECUTING']),
    ]);

    const rmcBalance = await providers.getRelayerBalance('rmc');
    const arbBalance = await providers.getRelayerBalance('arbitrum');

    return {
      today: {
        mintedAmount: dailyDepositAmount.toString(),
        dailyLimit: config.limits.dailyLimit.toString(),
        utilizationPercent: Number((dailyDepositAmount * 100n) / config.limits.dailyLimit),
      },
      deposits: {
        completed: depositCompleted,
        failed: depositFailed,
        pending: depositPending,
      },
      withdrawals: {
        completed: withdrawalCompleted,
        failed: withdrawalFailed,
        pending: withdrawalPending,
      },
      relayerBalances: {
        arbitrum: ethers.formatEther(arbBalance),
        rmc: ethers.formatEther(rmcBalance),
      },
      limits: {
        singleLimit: config.limits.singleLimit.toString(),
        dailyLimit: config.limits.dailyLimit.toString(),
      },
    };
  });

  // Retry a failed deposit task
  fastify.post<{ Params: RetryParams; Querystring: RetryQuery }>(
    '/retry/:taskId',
    async (
      request: FastifyRequest<{ Params: RetryParams; Querystring: RetryQuery }>,
      reply: FastifyReply
    ) => {
      const { taskId } = request.params;
      const { type = 'deposit' } = request.query;

      try {
        if (type === 'withdrawal') {
          await withdrawalProcessor.retryTask(taskId);
        } else {
          await depositProcessor.retryTask(taskId);
        }
        return { success: true, message: `${type} task queued for retry` };
      } catch (error) {
        return reply.status(400).send({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }
  );

  // Get failed deposit tasks
  fastify.get('/failed/deposits', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const tasks = await depositRepository.findByStatus(['FAILED']);

    return {
      total: tasks.length,
      items: tasks.map((t) => ({
        id: t.id,
        type: 'deposit',
        user: t.user,
        amount: t.amount.toString(),
        nonce: t.nonce.toString(),
        sourceTxHash: t.sourceTxHash,
        retryCount: t.retryCount,
        lastError: t.lastError,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  });

  // Get failed withdrawal tasks
  fastify.get('/failed/withdrawals', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const tasks = await withdrawalRepository.findByStatus(['FAILED']);

    return {
      total: tasks.length,
      items: tasks.map((t) => ({
        id: t.id,
        type: 'withdrawal',
        user: t.user,
        amount: t.amount.toString(),
        nonce: t.nonce.toString(),
        sourceTxHash: t.sourceTxHash,
        retryCount: t.retryCount,
        lastError: t.lastError,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  });

  // Get all failed tasks (both types)
  fastify.get('/failed', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const [depositTasks, withdrawalTasks] = await Promise.all([
      depositRepository.findByStatus(['FAILED']),
      withdrawalRepository.findByStatus(['FAILED']),
    ]);

    const allFailed = [
      ...depositTasks.map((t) => ({
        id: t.id,
        type: 'deposit' as const,
        user: t.user,
        amount: t.amount.toString(),
        nonce: t.nonce.toString(),
        sourceTxHash: t.sourceTxHash,
        retryCount: t.retryCount,
        lastError: t.lastError,
        createdAt: t.createdAt.toISOString(),
      })),
      ...withdrawalTasks.map((t) => ({
        id: t.id,
        type: 'withdrawal' as const,
        user: t.user,
        amount: t.amount.toString(),
        nonce: t.nonce.toString(),
        sourceTxHash: t.sourceTxHash,
        retryCount: t.retryCount,
        lastError: t.lastError,
        createdAt: t.createdAt.toISOString(),
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      total: allFailed.length,
      items: allFailed,
    };
  });

  // Get deposit task details
  fastify.get<{ Params: { taskId: string } }>(
    '/deposit/:taskId',
    async (request: FastifyRequest<{ Params: { taskId: string } }>, reply: FastifyReply) => {
      const { taskId } = request.params;
      const task = await depositRepository.findById(taskId);

      if (!task) {
        return reply.status(404).send({ error: 'Deposit task not found' });
      }

      return {
        id: task.id,
        type: 'deposit',
        status: task.status,
        user: task.user,
        amount: task.amount.toString(),
        fee: task.fee.toString(),
        nonce: task.nonce.toString(),
        sourceChain: 'arbitrum',
        targetChain: 'rmc',
        sourceTxHash: task.sourceTxHash,
        sourceBlock: task.sourceBlock.toString(),
        targetTxHash: task.targetTxHash,
        targetBlock: task.targetBlock?.toString(),
        confirmations: task.confirmations,
        retryCount: task.retryCount,
        lastError: task.lastError,
        createdAt: task.createdAt.toISOString(),
        processedAt: task.processedAt?.toISOString(),
        completedAt: task.completedAt?.toISOString(),
      };
    }
  );

  // Get withdrawal task details
  fastify.get<{ Params: { taskId: string } }>(
    '/withdrawal/:taskId',
    async (request: FastifyRequest<{ Params: { taskId: string } }>, reply: FastifyReply) => {
      const { taskId } = request.params;
      const task = await withdrawalRepository.findById(taskId);

      if (!task) {
        return reply.status(404).send({ error: 'Withdrawal task not found' });
      }

      return {
        id: task.id,
        type: 'withdrawal',
        status: task.status,
        user: task.user,
        amount: task.amount.toString(),
        nonce: task.nonce.toString(),
        sourceChain: 'rmc',
        targetChain: 'arbitrum',
        sourceTxHash: task.sourceTxHash,
        sourceBlock: task.sourceBlock.toString(),
        targetTxHash: task.targetTxHash,
        targetBlock: task.targetBlock?.toString(),
        confirmations: task.confirmations,
        retryCount: task.retryCount,
        lastError: task.lastError,
        createdAt: task.createdAt.toISOString(),
        processedAt: task.processedAt?.toISOString(),
        completedAt: task.completedAt?.toISOString(),
      };
    }
  );

  // Legacy endpoint for backwards compatibility
  fastify.get<{ Params: { taskId: string } }>(
    '/task/:taskId',
    async (request: FastifyRequest<{ Params: { taskId: string } }>, reply: FastifyReply) => {
      const { taskId } = request.params;

      // Try deposit first
      const depositTask = await depositRepository.findById(taskId);
      if (depositTask) {
        return {
          id: depositTask.id,
          type: 'deposit',
          status: depositTask.status,
          user: depositTask.user,
          amount: depositTask.amount.toString(),
          nonce: depositTask.nonce.toString(),
          sourceTxHash: depositTask.sourceTxHash,
          targetTxHash: depositTask.targetTxHash,
          confirmations: depositTask.confirmations,
          retryCount: depositTask.retryCount,
          lastError: depositTask.lastError,
          createdAt: depositTask.createdAt.toISOString(),
          completedAt: depositTask.completedAt?.toISOString(),
        };
      }

      // Try withdrawal
      const withdrawalTask = await withdrawalRepository.findById(taskId);
      if (withdrawalTask) {
        return {
          id: withdrawalTask.id,
          type: 'withdrawal',
          status: withdrawalTask.status,
          user: withdrawalTask.user,
          amount: withdrawalTask.amount.toString(),
          nonce: withdrawalTask.nonce.toString(),
          sourceTxHash: withdrawalTask.sourceTxHash,
          targetTxHash: withdrawalTask.targetTxHash,
          confirmations: withdrawalTask.confirmations,
          retryCount: withdrawalTask.retryCount,
          lastError: withdrawalTask.lastError,
          createdAt: withdrawalTask.createdAt.toISOString(),
          completedAt: withdrawalTask.completedAt?.toISOString(),
        };
      }

      return reply.status(404).send({ error: 'Task not found' });
    }
  );
}
