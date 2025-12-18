import { prisma } from '../db/client.js';
import { createChildLogger } from '../monitoring/logger.js';
import { DailyStats } from '@prisma/client';

// Subgraph response types
interface SubgraphResponse {
  data?: {
    bridgeGlobalStats?: {
      totalDeposits: string;
      totalDepositAmount: string;
      totalWithdrawals: string;
      totalWithdrawalAmount: string;
      uniqueUsers: string;
    };
  };
}

const logger = createChildLogger('stats-aggregator');

// Subgraph endpoints from environment variables
const BRIDGE_SUBGRAPH_URL = process.env.BRIDGE_SUBGRAPH_URL || 'https://api.studio.thegraph.com/query/1718697/rmc-bridge/v1.0.0';
const ICO_SUBGRAPH_URL = process.env.ICO_SUBGRAPH_URL || 'https://api.studio.thegraph.com/query/1718697/rmc-ico/v1.1.0';

// Cache TTL in minutes
const CACHE_TTL_MINUTES = 10;

// Dashboard stats interface
export interface DashboardStats {
  bridge: {
    totalDeposits: number;
    totalDepositAmount: string;
    totalWithdrawals: number;
    totalWithdrawalAmount: string;
    totalLocked: string;
    uniqueUsers: number;
  };
  dailyStats: DailyStatsEntry[];
  lastUpdated: string;
}

export interface DailyStatsEntry {
  date: string;
  depositCount: number;
  depositAmount: string;
  withdrawalCount: number;
  withdrawalAmount: string;
}

// GraphQL query for bridge global stats
const BRIDGE_STATS_QUERY = `
  query GetBridgeStats {
    bridgeGlobalStats(id: "global") {
      totalDeposits
      totalDepositAmount
      totalWithdrawals
      totalWithdrawalAmount
      uniqueUsers
    }
  }
`;

// GraphQL query for deposits with timestamps for daily aggregation
const DEPOSITS_QUERY = `
  query GetDeposits($first: Int!, $skip: Int!) {
    deposits(first: $first, skip: $skip, orderBy: timestamp, orderDirection: desc) {
      id
      amount
      timestamp
    }
  }
`;

// GraphQL query for withdrawals with timestamps
const WITHDRAWALS_QUERY = `
  query GetWithdrawals($first: Int!, $skip: Int!) {
    withdrawals(first: $first, skip: $skip, orderBy: timestamp, orderDirection: desc) {
      id
      amount
      timestamp
    }
  }
`;

class StatsAggregator {
  /**
   * Get dashboard stats with caching
   */
  async getDashboardStats(): Promise<DashboardStats> {
    const cacheKey = 'dashboard';

    // Check cache
    const cached = await this.getFromCache(cacheKey);
    if (cached) {
      logger.debug('Returning cached dashboard stats');
      return cached as DashboardStats;
    }

    logger.info('Cache miss, aggregating dashboard stats...');

    // Aggregate fresh data
    const stats = await this.aggregateDashboardStats();

    // Save to cache
    await this.saveToCache(cacheKey, stats);

    return stats;
  }

  /**
   * Get daily stats for charts
   */
  async getDailyStats(days: number = 7): Promise<DailyStatsEntry[]> {
    const cacheKey = `daily-${days}`;

    // Check cache
    const cached = await this.getFromCache(cacheKey);
    if (cached) {
      return cached as DailyStatsEntry[];
    }

    // Aggregate from database
    const stats = await this.aggregateDailyStats(days);

    // Save to cache
    await this.saveToCache(cacheKey, stats);

    return stats;
  }

  /**
   * Force refresh cache
   */
  async refreshCache(): Promise<void> {
    logger.info('Force refreshing stats cache...');

    // Delete all stats caches
    await prisma.statsCache.deleteMany({
      where: {
        id: { startsWith: 'dashboard' },
      },
    });
    await prisma.statsCache.deleteMany({
      where: {
        id: { startsWith: 'daily' },
      },
    });

    // Pre-populate cache
    await this.getDashboardStats();
    await this.getDailyStats(7);

    logger.info('Stats cache refreshed');
  }

  /**
   * Get from cache if not expired
   */
  private async getFromCache(key: string): Promise<unknown | null> {
    try {
      const cache = await prisma.statsCache.findUnique({
        where: { id: key },
      });

      if (cache && cache.expiresAt > new Date()) {
        return cache.data;
      }

      return null;
    } catch (error) {
      logger.warn({ error }, 'Cache read error');
      return null;
    }
  }

  /**
   * Save to cache with TTL
   */
  private async saveToCache(key: string, data: unknown): Promise<void> {
    try {
      const expiresAt = new Date(Date.now() + CACHE_TTL_MINUTES * 60 * 1000);

      await prisma.statsCache.upsert({
        where: { id: key },
        update: {
          data: data as object,
          expiresAt,
        },
        create: {
          id: key,
          data: data as object,
          expiresAt,
        },
      });
    } catch (error) {
      logger.warn({ error }, 'Cache write error');
    }
  }

  /**
   * Aggregate dashboard stats from Subgraph
   */
  private async aggregateDashboardStats(): Promise<DashboardStats> {
    // Fetch from Subgraph
    const bridgeStats = await this.fetchFromSubgraph(BRIDGE_SUBGRAPH_URL, BRIDGE_STATS_QUERY) as SubgraphResponse | null;

    const globalStats = bridgeStats?.data?.bridgeGlobalStats || {
      totalDeposits: 0,
      totalDepositAmount: '0',
      totalWithdrawals: 0,
      totalWithdrawalAmount: '0',
      uniqueUsers: 0,
    };

    // Calculate total locked
    const depositAmount = BigInt(globalStats.totalDepositAmount || '0');
    const withdrawalAmount = BigInt(globalStats.totalWithdrawalAmount || '0');
    const totalLocked = depositAmount - withdrawalAmount;

    // Get daily stats for chart
    const dailyStats = await this.aggregateDailyStats(7);

    return {
      bridge: {
        totalDeposits: Number(globalStats.totalDeposits) || 0,
        totalDepositAmount: globalStats.totalDepositAmount || '0',
        totalWithdrawals: Number(globalStats.totalWithdrawals) || 0,
        totalWithdrawalAmount: globalStats.totalWithdrawalAmount || '0',
        totalLocked: totalLocked.toString(),
        uniqueUsers: Number(globalStats.uniqueUsers) || 0,
      },
      dailyStats,
      lastUpdated: new Date().toISOString(),
    };
  }

  /**
   * Aggregate daily stats from database
   */
  private async aggregateDailyStats(days: number): Promise<DailyStatsEntry[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    // Get from database DailyStats table
    const dailyRecords = await prisma.dailyStats.findMany({
      where: {
        date: { gte: startDate },
      },
      orderBy: { date: 'asc' },
    });

    // Fill in missing days with zeros
    const result: DailyStatsEntry[] = [];
    const now = new Date();

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);

      const dateStr = date.toISOString().split('T')[0];
      const record = dailyRecords.find(
        (r: DailyStats) => r.date.toISOString().split('T')[0] === dateStr
      );

      result.push({
        date: dateStr,
        depositCount: record?.depositCount || 0,
        depositAmount: (record?.depositAmount || 0n).toString(),
        withdrawalCount: record?.withdrawCount || 0,
        withdrawalAmount: (record?.withdrawAmount || 0n).toString(),
      });
    }

    return result;
  }

  /**
   * Fetch data from Subgraph
   */
  private async fetchFromSubgraph(
    url: string,
    query: string,
    variables?: Record<string, unknown>
  ): Promise<unknown> {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });

      if (!response.ok) {
        throw new Error(`Subgraph request failed: ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      logger.error({ error, url }, 'Subgraph fetch error');
      return null;
    }
  }

  /**
   * Update daily stats (called by processors after completing tasks)
   */
  async updateDailyStats(
    type: 'deposit' | 'withdrawal',
    amount: bigint,
    success: boolean
  ): Promise<void> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    try {
      await prisma.dailyStats.upsert({
        where: { date: today },
        update: success
          ? type === 'deposit'
            ? {
                depositCount: { increment: 1 },
                depositAmount: { increment: amount },
              }
            : {
                withdrawCount: { increment: 1 },
                withdrawAmount: { increment: amount },
              }
          : { failedCount: { increment: 1 } },
        create: {
          date: today,
          depositCount: type === 'deposit' && success ? 1 : 0,
          depositAmount: type === 'deposit' && success ? amount : 0n,
          withdrawCount: type === 'withdrawal' && success ? 1 : 0,
          withdrawAmount: type === 'withdrawal' && success ? amount : 0n,
          failedCount: success ? 0 : 1,
        },
      });

      // Invalidate cache
      await prisma.statsCache.deleteMany({
        where: {
          id: { startsWith: 'daily' },
        },
      });
    } catch (error) {
      logger.warn({ error }, 'Failed to update daily stats');
    }
  }
}

export const statsAggregator = new StatsAggregator();
