"use client";

import { useState, useEffect } from "react";
import { SUBGRAPH } from "@/lib/constants/contracts";

interface BridgeStats {
  totalDeposits: number;
  totalDepositAmount: string;
  totalWithdrawals: number;
  totalWithdrawalAmount: string;
  uniqueUsers: number;
  totalLocked: string; // Calculated: deposits - withdrawals
}

const BRIDGE_STATS_QUERY = `
  query GetBridgeStats {
    bridgeGlobalStats(id: "global") {
      id
      totalDeposits
      totalDepositAmount
      totalWithdrawals
      totalWithdrawalAmount
      uniqueUsers
    }
  }
`;

export function useBridgeStats() {
  const [stats, setStats] = useState<BridgeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        const response = await fetch(SUBGRAPH.BRIDGE, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query: BRIDGE_STATS_QUERY }),
        });

        const data = await response.json();

        if (data.errors) {
          throw new Error(data.errors[0].message);
        }

        const globalStats = data.data?.bridgeGlobalStats;

        if (globalStats) {
          const depositAmount = BigInt(globalStats.totalDepositAmount || "0");
          const withdrawalAmount = BigInt(globalStats.totalWithdrawalAmount || "0");
          const totalLocked = depositAmount - withdrawalAmount;

          setStats({
            totalDeposits: Number(globalStats.totalDeposits) || 0,
            totalDepositAmount: globalStats.totalDepositAmount || "0",
            totalWithdrawals: Number(globalStats.totalWithdrawals) || 0,
            totalWithdrawalAmount: globalStats.totalWithdrawalAmount || "0",
            uniqueUsers: Number(globalStats.uniqueUsers) || 0,
            totalLocked: totalLocked.toString(),
          });
        } else {
          // No stats yet
          setStats({
            totalDeposits: 0,
            totalDepositAmount: "0",
            totalWithdrawals: 0,
            totalWithdrawalAmount: "0",
            uniqueUsers: 0,
            totalLocked: "0",
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch stats");
      } finally {
        setLoading(false);
      }
    }

    fetchStats();

    // Refresh every 30 seconds
    const interval = setInterval(fetchStats, 30000);
    return () => clearInterval(interval);
  }, []);

  return { stats, loading, error };
}

// Helper function to format token amount
export function formatTokenAmount(amount: string, decimals: number = 6): string {
  const num = Number(amount) / Math.pow(10, decimals);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
