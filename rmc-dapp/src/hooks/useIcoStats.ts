"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { SUBGRAPH } from "@/lib/constants/contracts";

interface RoundInfo {
  id: string;
  number: number;
  target: string;
  raised: string;
  investorCount: number;
  status: string;
  rate: string;
}

interface IcoStats {
  roundA: RoundInfo | null;
  roundB: RoundInfo | null;
  totalRaised: string;
  totalInvestors: number;
  currentRound: number;
}

interface IcoStatsResult {
  stats: IcoStats | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

const ICO_STATS_QUERY = `
  query GetIcoStats {
    rounds {
      id
      number
      target
      raised
      investorCount
      status
      rate
    }
    icoglobalStats(id: "global") {
      totalRaised
      totalInvestors
      currentRound
    }
  }
`;

// Default stats to use when Subgraph is unavailable
const DEFAULT_STATS: IcoStats = {
  roundA: {
    id: "roundA",
    number: 1,
    target: "1000000000000", // $1M USDC (6 decimals)
    raised: "0",
    investorCount: 0,
    status: "ACTIVE",
    rate: "20000000000000000000", // 20 RMH per USDC (18 decimals)
  },
  roundB: null,
  totalRaised: "0",
  totalInvestors: 0,
  currentRound: 1,
};

export function useIcoStats(): IcoStatsResult {
  const [stats, setStats] = useState<IcoStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastSuccessfulStats = useRef<IcoStats | null>(null);
  const retryCount = useRef(0);

  const fetchStats = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) {
        setLoading(true);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const response = await fetch(SUBGRAPH.ICO, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: ICO_STATS_QUERY }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const data = await response.json();

      if (data.errors) {
        throw new Error(data.errors[0].message);
      }

      const rounds = data.data?.rounds || [];
      const globalStats = data.data?.icoglobalStats;

      const roundA = rounds.find((r: RoundInfo) => r.number === 1) || null;
      const roundB = rounds.find((r: RoundInfo) => r.number === 2) || null;

      const newStats: IcoStats = {
        roundA,
        roundB,
        totalRaised: globalStats?.totalRaised || "0",
        totalInvestors: globalStats?.totalInvestors || 0,
        currentRound: globalStats?.currentRound || 1,
      };

      setStats(newStats);
      lastSuccessfulStats.current = newStats;
      setError(null);
      retryCount.current = 0;
    } catch (err) {
      console.warn("Failed to fetch ICO stats:", err);
      retryCount.current += 1;

      // Use last successful stats or defaults, don't set error that breaks UI
      if (lastSuccessfulStats.current) {
        setStats(lastSuccessfulStats.current);
        // Only set error after multiple failures
        if (retryCount.current >= 3) {
          setError("Using cached data - Subgraph temporarily unavailable");
        }
      } else {
        // First load failed, use defaults
        setStats(DEFAULT_STATS);
        lastSuccessfulStats.current = DEFAULT_STATS;
      }
    } finally {
      if (isInitial) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchStats(true);

    // Refresh every 30 seconds
    const interval = setInterval(() => fetchStats(false), 30000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  const refetch = useCallback(() => {
    fetchStats(false);
  }, [fetchStats]);

  return { stats, loading, error, refetch };
}

// Helper to calculate progress percentage
export function calculateProgress(raised: string, target: string): number {
  const raisedNum = Number(raised);
  const targetNum = Number(target);

  if (targetNum === 0) return 0;
  return Math.min((raisedNum / targetNum) * 100, 100);
}
