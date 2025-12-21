"use client";

import { useState, useEffect, useCallback, useRef } from "react";

interface ProtocolStats {
  // Treasury (60% ICO)
  treasuryUsdcBalance: bigint;
  treasuryUsdcBalanceFormatted: string;

  // Liquidity (40% ICO)
  liquidityUsdcBalance: bigint;
  liquidityUsdcBalanceFormatted: string;

  // Vault (Bridge)
  vaultUsdcBalance: bigint;
  vaultUsdcBalanceFormatted: string;

  // USDR on RMC
  usdrTotalSupply: bigint;
  usdrTotalSupplyFormatted: string;

  // ICO from contract
  icoRaised: bigint;
  icoRaisedFormatted: string;
  icoTarget: bigint;
  icoTargetFormatted: string;
  icoProgress: number;
  roundActive: boolean;

  // Computed
  vaultUtilization: number; // USDR / Vault balance ratio
}

interface UseProtocolStatsResult {
  stats: ProtocolStats | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

interface ApiResponse {
  treasury: {
    balance: string;
    balanceFormatted: string;
  };
  liquidity: {
    balance: string;
    balanceFormatted: string;
  };
  vault: {
    balance: string;
    balanceFormatted: string;
  };
  usdr: {
    totalSupply: string;
    totalSupplyFormatted: string;
  };
  ico: {
    raised: string;
    raisedFormatted: string;
    target: string;
    targetFormatted: string;
    progress: number;
    roundActive: boolean;
  };
  vaultUtilization: number;
}

export function useProtocolStats(): UseProtocolStatsResult {
  const [stats, setStats] = useState<ProtocolStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastSuccessfulStats = useRef<ProtocolStats | null>(null);
  const isFetching = useRef(false);

  const fetchStats = useCallback(async (showLoading = true) => {
    if (isFetching.current) return;

    isFetching.current = true;

    try {
      if (showLoading && !lastSuccessfulStats.current) {
        setLoading(true);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch("/api/protocol-stats", {
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error("Failed to fetch protocol stats");
      }

      const data: ApiResponse = await response.json();

      const newStats: ProtocolStats = {
        treasuryUsdcBalance: BigInt(data.treasury.balance),
        treasuryUsdcBalanceFormatted: data.treasury.balanceFormatted,
        liquidityUsdcBalance: BigInt(data.liquidity.balance),
        liquidityUsdcBalanceFormatted: data.liquidity.balanceFormatted,
        vaultUsdcBalance: BigInt(data.vault.balance),
        vaultUsdcBalanceFormatted: data.vault.balanceFormatted,
        usdrTotalSupply: BigInt(data.usdr.totalSupply),
        usdrTotalSupplyFormatted: data.usdr.totalSupplyFormatted,
        icoRaised: BigInt(data.ico.raised),
        icoRaisedFormatted: data.ico.raisedFormatted,
        icoTarget: BigInt(data.ico.target),
        icoTargetFormatted: data.ico.targetFormatted,
        icoProgress: data.ico.progress,
        roundActive: data.ico.roundActive,
        vaultUtilization: data.vaultUtilization,
      };

      setStats(newStats);
      lastSuccessfulStats.current = newStats;
      setError(null);
    } catch (err) {
      console.warn("Failed to fetch protocol stats:", err);
      // Use cached data if available
      if (lastSuccessfulStats.current) {
        setStats(lastSuccessfulStats.current);
      }
      // Don't set error state to avoid breaking UI
    } finally {
      setLoading(false);
      isFetching.current = false;
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchStats(true);
  }, [fetchStats]);

  // Refresh every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      fetchStats(false);
    }, 30000);

    return () => clearInterval(interval);
  }, [fetchStats]);

  const refetch = useCallback(() => {
    fetchStats(false);
  }, [fetchStats]);

  return { stats, loading, error, refetch };
}
