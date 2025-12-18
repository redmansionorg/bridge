import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { depositRepository } from '../../db/repositories/deposit-repository.js';
import { withdrawalRepository } from '../../db/repositories/withdrawal-repository.js';

interface TxHashParams {
  txHash: string;
}

interface AddressParams {
  address: string;
}

interface PaginationQuery {
  limit?: number;
  offset?: number;
}

export async function statusRoutes(fastify: FastifyInstance): Promise<void> {
  // Query cross-chain status by source transaction hash
  fastify.get<{ Params: TxHashParams }>(
    '/status/:txHash',
    async (request: FastifyRequest<{ Params: TxHashParams }>, reply: FastifyReply) => {
      const { txHash } = request.params;

      // Try deposit first
      const depositTask = await depositRepository.findBySourceTxHash(txHash);
      if (depositTask) {
        return {
          type: 'deposit',
          status: depositTask.status,
          sourceChain: 'arbitrum',
          targetChain: 'rmc',
          sourceTxHash: depositTask.sourceTxHash,
          targetTxHash: depositTask.targetTxHash,
          amount: depositTask.amount.toString(),
          user: depositTask.user,
          nonce: depositTask.nonce.toString(),
          confirmations: depositTask.confirmations,
          retryCount: depositTask.retryCount,
          lastError: depositTask.lastError,
          createdAt: depositTask.createdAt.toISOString(),
          processedAt: depositTask.processedAt?.toISOString(),
          completedAt: depositTask.completedAt?.toISOString(),
        };
      }

      // Then try withdrawal
      const withdrawalTask = await withdrawalRepository.findBySourceTxHash(txHash);
      if (withdrawalTask) {
        return {
          type: 'withdrawal',
          status: withdrawalTask.status,
          sourceChain: 'rmc',
          targetChain: 'arbitrum',
          sourceTxHash: withdrawalTask.sourceTxHash,
          targetTxHash: withdrawalTask.targetTxHash,
          amount: withdrawalTask.amount.toString(),
          user: withdrawalTask.user,
          nonce: withdrawalTask.nonce.toString(),
          confirmations: withdrawalTask.confirmations,
          retryCount: withdrawalTask.retryCount,
          lastError: withdrawalTask.lastError,
          createdAt: withdrawalTask.createdAt.toISOString(),
          processedAt: withdrawalTask.processedAt?.toISOString(),
          completedAt: withdrawalTask.completedAt?.toISOString(),
        };
      }

      return reply.status(404).send({ error: 'Transaction not found' });
    }
  );

  // Query user's cross-chain history
  fastify.get<{ Params: AddressParams; Querystring: PaginationQuery }>(
    '/history/:address',
    async (
      request: FastifyRequest<{ Params: AddressParams; Querystring: PaginationQuery }>,
      _reply: FastifyReply
    ) => {
      const { address } = request.params;
      const { limit = 20, offset = 0 } = request.query;

      // Query params come as strings, convert to numbers
      const limitNum = typeof limit === 'string' ? parseInt(limit, 10) : limit;
      const offsetNum = typeof offset === 'string' ? parseInt(offset, 10) : offset;

      const normalizedAddress = address.toLowerCase();

      const [deposits, withdrawals] = await Promise.all([
        depositRepository.findByUser(normalizedAddress, limitNum, offsetNum),
        withdrawalRepository.findByUser(normalizedAddress, limitNum, offsetNum),
      ]);

      // Merge and sort by createdAt
      const history = [
        ...deposits.map((d) => ({
          type: 'deposit' as const,
          status: d.status,
          sourceChain: 'arbitrum',
          targetChain: 'rmc',
          sourceTxHash: d.sourceTxHash,
          targetTxHash: d.targetTxHash,
          amount: d.amount.toString(),
          nonce: d.nonce.toString(),
          createdAt: d.createdAt.toISOString(),
          completedAt: d.completedAt?.toISOString(),
        })),
        ...withdrawals.map((w) => ({
          type: 'withdrawal' as const,
          status: w.status,
          sourceChain: 'rmc',
          targetChain: 'arbitrum',
          sourceTxHash: w.sourceTxHash,
          targetTxHash: w.targetTxHash,
          amount: w.amount.toString(),
          nonce: w.nonce.toString(),
          createdAt: w.createdAt.toISOString(),
          completedAt: w.completedAt?.toISOString(),
        })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      return {
        address: normalizedAddress,
        total: history.length,
        items: history.slice(0, limitNum),
      };
    }
  );

  // Get pending tasks count
  fastify.get('/pending', async (_request: FastifyRequest, _reply: FastifyReply) => {
    const pendingStatuses: Array<'PENDING' | 'CONFIRMING' | 'READY' | 'EXECUTING'> = [
      'PENDING',
      'CONFIRMING',
      'READY',
      'EXECUTING',
    ];

    const [depositPending, withdrawalPending] = await Promise.all([
      depositRepository.countByStatus(pendingStatuses),
      withdrawalRepository.countByStatus(pendingStatuses),
    ]);

    return {
      deposits: depositPending,
      withdrawals: withdrawalPending,
      total: depositPending + withdrawalPending,
    };
  });

  // Get recent tasks
  fastify.get<{ Querystring: PaginationQuery }>(
    '/recent',
    async (
      request: FastifyRequest<{ Querystring: PaginationQuery }>,
      _reply: FastifyReply
    ) => {
      const { limit = 50 } = request.query;
      const limitNum = typeof limit === 'string' ? parseInt(limit, 10) : limit;

      const [deposits, withdrawals] = await Promise.all([
        depositRepository.getRecentTasks(limitNum),
        withdrawalRepository.getRecentTasks(limitNum),
      ]);

      const tasks = [
        ...deposits.map((d) => ({
          type: 'deposit' as const,
          id: d.id,
          status: d.status,
          user: d.user,
          amount: d.amount.toString(),
          nonce: d.nonce.toString(),
          sourceTxHash: d.sourceTxHash,
          targetTxHash: d.targetTxHash,
          createdAt: d.createdAt.toISOString(),
        })),
        ...withdrawals.map((w) => ({
          type: 'withdrawal' as const,
          id: w.id,
          status: w.status,
          user: w.user,
          amount: w.amount.toString(),
          nonce: w.nonce.toString(),
          sourceTxHash: w.sourceTxHash,
          targetTxHash: w.targetTxHash,
          createdAt: w.createdAt.toISOString(),
        })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      return {
        total: tasks.length,
        items: tasks.slice(0, limitNum),
      };
    }
  );
}
