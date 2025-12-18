"use client";

import { useState, useEffect } from "react";
import { SUBGRAPH } from "@/lib/constants/contracts";

interface DailyData {
  date: string;
  depositCount: number;
  depositAmount: bigint;
  withdrawalCount: number;
  withdrawalAmount: bigint;
  uniqueUsers: string[];
}

interface DailyStatsResult {
  // For TVL trend chart
  tvlTrend: { date: string; value: number }[];
  // For users chart
  usersTrend: { date: string; value: number }[];
  // For transactions comparison chart
  transactionsTrend: { date: string; deposits: number; withdrawals: number }[];
  // Loading state
  loading: boolean;
  error: string | null;
}

// Query to get deposits with timestamps
const DEPOSITS_QUERY = `
  query GetDeposits($first: Int!, $skip: Int!) {
    deposits(first: $first, skip: $skip, orderBy: timestamp, orderDirection: desc) {
      id
      user
      amount
      timestamp
    }
  }
`;

// Query to get withdrawals with timestamps
const WITHDRAWALS_QUERY = `
  query GetWithdrawals($first: Int!, $skip: Int!) {
    withdrawals(first: $first, skip: $skip, orderBy: timestamp, orderDirection: desc) {
      id
      user
      amount
      timestamp
    }
  }
`;

function getDayKey(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  return date.toISOString().split("T")[0];
}

function generateDateRange(days: number): string[] {
  const dates: string[] = [];
  const now = new Date();

  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    dates.push(date.toISOString().split("T")[0]);
  }

  return dates;
}

export function useDailyStats(days: number = 7): DailyStatsResult {
  const [tvlTrend, setTvlTrend] = useState<{ date: string; value: number }[]>([]);
  const [usersTrend, setUsersTrend] = useState<{ date: string; value: number }[]>([]);
  const [transactionsTrend, setTransactionsTrend] = useState<
    { date: string; deposits: number; withdrawals: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        // Fetch deposits
        const depositsRes = await fetch(SUBGRAPH.BRIDGE, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: DEPOSITS_QUERY,
            variables: { first: 1000, skip: 0 },
          }),
        });
        const depositsData = await depositsRes.json();

        // Fetch withdrawals
        const withdrawalsRes = await fetch(SUBGRAPH.BRIDGE, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: WITHDRAWALS_QUERY,
            variables: { first: 1000, skip: 0 },
          }),
        });
        const withdrawalsData = await withdrawalsRes.json();

        const deposits = depositsData.data?.deposits || [];
        const withdrawals = withdrawalsData.data?.withdrawals || [];

        // Generate date range
        const dateRange = generateDateRange(days);

        // Initialize daily data map
        const dailyMap = new Map<string, DailyData>();
        dateRange.forEach((date) => {
          dailyMap.set(date, {
            date,
            depositCount: 0,
            depositAmount: BigInt(0),
            withdrawalCount: 0,
            withdrawalAmount: BigInt(0),
            uniqueUsers: [],
          });
        });

        // Process deposits
        for (const deposit of deposits) {
          const dayKey = getDayKey(Number(deposit.timestamp));
          const dayData = dailyMap.get(dayKey);
          if (dayData) {
            dayData.depositCount += 1;
            dayData.depositAmount += BigInt(deposit.amount);
            if (!dayData.uniqueUsers.includes(deposit.user)) {
              dayData.uniqueUsers.push(deposit.user);
            }
          }
        }

        // Process withdrawals
        for (const withdrawal of withdrawals) {
          const dayKey = getDayKey(Number(withdrawal.timestamp));
          const dayData = dailyMap.get(dayKey);
          if (dayData) {
            dayData.withdrawalCount += 1;
            dayData.withdrawalAmount += BigInt(withdrawal.amount);
            if (!dayData.uniqueUsers.includes(withdrawal.user)) {
              dayData.uniqueUsers.push(withdrawal.user);
            }
          }
        }

        // Calculate cumulative TVL (running total)
        let cumulativeTvl = BigInt(0);

        // First, calculate total TVL from all historical data
        for (const deposit of deposits) {
          cumulativeTvl += BigInt(deposit.amount);
        }
        for (const withdrawal of withdrawals) {
          cumulativeTvl -= BigInt(withdrawal.amount);
        }

        // Now calculate daily TVL trend (for the last N days)
        // We'll show the TVL at the end of each day
        const tvlData: { date: string; value: number }[] = [];
        const usersData: { date: string; value: number }[] = [];
        const txData: { date: string; deposits: number; withdrawals: number }[] = [];

        // Calculate TVL at the start of the date range by subtracting recent activity
        let tvlAtStart = cumulativeTvl;
        for (let i = dateRange.length - 1; i >= 0; i--) {
          const dayData = dailyMap.get(dateRange[i]);
          if (dayData) {
            tvlAtStart -= dayData.depositAmount;
            tvlAtStart += dayData.withdrawalAmount;
          }
        }

        // Build the trend data
        let runningTvl = tvlAtStart;
        for (const date of dateRange) {
          const dayData = dailyMap.get(date)!;

          // Update running TVL
          runningTvl += dayData.depositAmount;
          runningTvl -= dayData.withdrawalAmount;

          // Format date for display (MM/DD)
          const displayDate = date.slice(5); // "MM-DD"

          tvlData.push({
            date: displayDate,
            value: Number(runningTvl) / 1e6, // Convert to USDC (6 decimals)
          });

          usersData.push({
            date: displayDate,
            value: dayData.uniqueUsers.length,
          });

          txData.push({
            date: displayDate,
            deposits: dayData.depositCount,
            withdrawals: dayData.withdrawalCount,
          });
        }

        setTvlTrend(tvlData);
        setUsersTrend(usersData);
        setTransactionsTrend(txData);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch daily stats");
      } finally {
        setLoading(false);
      }
    }

    fetchData();

    // Refresh every 60 seconds
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, [days]);

  return { tvlTrend, usersTrend, transactionsTrend, loading, error };
}
