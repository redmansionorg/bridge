import { TaskStatus, WithdrawalTask } from '@prisma/client';
import { prisma } from '../client.js';

export interface CreateWithdrawalInput {
  sourceTxHash: string;
  sourceBlock: bigint;
  sourceTimestamp: Date;
  nonce: bigint;
  user: string;
  amount: bigint;
  status?: TaskStatus;
}

export interface UpdateWithdrawalInput {
  status?: TaskStatus;
  confirmations?: number;
  retryCount?: number;
  lastError?: string | null;
  targetTxHash?: string;
  targetBlock?: bigint;
  targetTimestamp?: Date;
  processedAt?: Date;
  completedAt?: Date;
}

class WithdrawalRepository {
  async create(data: CreateWithdrawalInput): Promise<WithdrawalTask> {
    return prisma.withdrawalTask.create({
      data: {
        ...data,
        status: data.status || 'PENDING',
      },
    });
  }

  async findById(id: string): Promise<WithdrawalTask | null> {
    return prisma.withdrawalTask.findUnique({ where: { id } });
  }

  async findByNonce(nonce: bigint): Promise<WithdrawalTask | null> {
    return prisma.withdrawalTask.findUnique({ where: { nonce } });
  }

  async findBySourceTxHash(txHash: string): Promise<WithdrawalTask | null> {
    return prisma.withdrawalTask.findUnique({ where: { sourceTxHash: txHash } });
  }

  async findByStatus(statuses: TaskStatus[]): Promise<WithdrawalTask[]> {
    return prisma.withdrawalTask.findMany({
      where: { status: { in: statuses } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findByUser(user: string, limit = 20, offset = 0): Promise<WithdrawalTask[]> {
    return prisma.withdrawalTask.findMany({
      where: { user: user.toLowerCase() },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async update(id: string, data: UpdateWithdrawalInput): Promise<WithdrawalTask> {
    return prisma.withdrawalTask.update({
      where: { id },
      data,
    });
  }

  async countByStatus(statuses: TaskStatus[]): Promise<number> {
    return prisma.withdrawalTask.count({
      where: { status: { in: statuses } },
    });
  }

  async getRecentTasks(limit = 50): Promise<WithdrawalTask[]> {
    return prisma.withdrawalTask.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getMaxNonce(): Promise<bigint | null> {
    const result = await prisma.withdrawalTask.findFirst({
      orderBy: { nonce: 'desc' },
      select: { nonce: true },
    });
    return result?.nonce ?? null;
  }
}

export const withdrawalRepository = new WithdrawalRepository();
