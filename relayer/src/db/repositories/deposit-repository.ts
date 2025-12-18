import { TaskStatus, DepositTask, Prisma } from '@prisma/client';
import { prisma } from '../client.js';

export interface CreateDepositInput {
  sourceTxHash: string;
  sourceBlock: bigint;
  sourceTimestamp: Date;
  nonce: bigint;
  user: string;
  amount: bigint;
  fee?: bigint;
  status?: TaskStatus;
}

export interface UpdateDepositInput {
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

class DepositRepository {
  async create(data: CreateDepositInput): Promise<DepositTask> {
    return prisma.depositTask.create({
      data: {
        ...data,
        status: data.status || 'PENDING',
      },
    });
  }

  async findById(id: string): Promise<DepositTask | null> {
    return prisma.depositTask.findUnique({ where: { id } });
  }

  async findByNonce(nonce: bigint): Promise<DepositTask | null> {
    return prisma.depositTask.findUnique({ where: { nonce } });
  }

  async findBySourceTxHash(txHash: string): Promise<DepositTask | null> {
    return prisma.depositTask.findUnique({ where: { sourceTxHash: txHash } });
  }

  async findByStatus(statuses: TaskStatus[]): Promise<DepositTask[]> {
    return prisma.depositTask.findMany({
      where: { status: { in: statuses } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findByUser(user: string, limit = 20, offset = 0): Promise<DepositTask[]> {
    return prisma.depositTask.findMany({
      where: { user: user.toLowerCase() },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async update(id: string, data: UpdateDepositInput): Promise<DepositTask> {
    return prisma.depositTask.update({
      where: { id },
      data,
    });
  }

  async countByStatus(statuses: TaskStatus[]): Promise<number> {
    return prisma.depositTask.count({
      where: { status: { in: statuses } },
    });
  }

  async getRecentTasks(limit = 50): Promise<DepositTask[]> {
    return prisma.depositTask.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getDailyAmount(date: Date): Promise<bigint> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const result = await prisma.depositTask.aggregate({
      _sum: { amount: true },
      where: {
        status: 'COMPLETED',
        completedAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });

    return result._sum.amount || 0n;
  }
}

export const depositRepository = new DepositRepository();
