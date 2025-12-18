"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAccount } from "wagmi";

interface VestingData {
  allocation: bigint;
  allocationFormatted: string;
  claimed: bigint;
  claimedFormatted: string;
  claimable: bigint;
  claimableFormatted: string;
  locked: bigint;
  lockedFormatted: string;
  vestingStarted: boolean;
  vestingDuration: number;
  vestingDurationMonths: number;
}

interface UseVestingDataResult {
  data: VestingData | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

interface ApiResponse {
  allocation: string;
  allocationFormatted: string;
  claimed: string;
  claimedFormatted: string;
  claimable: string;
  claimableFormatted: string;
  locked: string;
  lockedFormatted: string;
  vestingStarted: boolean;
  vestingDuration: string;
  vestingDurationMonths: number;
}

export function useVestingData(): UseVestingDataResult {
  const { address, isConnected } = useAccount();
  const [data, setData] = useState<VestingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastSuccessfulData = useRef<VestingData | null>(null);
  const isFetching = useRef(false);

  const fetchData = useCallback(async (showLoading = true) => {
    if (!isConnected || !address || isFetching.current) {
      return;
    }

    isFetching.current = true;

    try {
      if (showLoading && !lastSuccessfulData.current) {
        setLoading(true);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(`/api/vesting/${address}`, {
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error("Failed to fetch vesting data");
      }

      const apiData: ApiResponse = await response.json();

      const newData: VestingData = {
        allocation: BigInt(apiData.allocation),
        allocationFormatted: apiData.allocationFormatted,
        claimed: BigInt(apiData.claimed),
        claimedFormatted: apiData.claimedFormatted,
        claimable: BigInt(apiData.claimable),
        claimableFormatted: apiData.claimableFormatted,
        locked: BigInt(apiData.locked),
        lockedFormatted: apiData.lockedFormatted,
        vestingStarted: apiData.vestingStarted,
        vestingDuration: Number(apiData.vestingDuration),
        vestingDurationMonths: apiData.vestingDurationMonths,
      };

      setData(newData);
      lastSuccessfulData.current = newData;
      setError(null);
    } catch (err) {
      console.warn("Failed to fetch vesting data:", err);
      if (lastSuccessfulData.current) {
        setData(lastSuccessfulData.current);
      }
    } finally {
      setLoading(false);
      isFetching.current = false;
    }
  }, [address, isConnected]);

  // Initial fetch
  useEffect(() => {
    if (!isConnected || !address) {
      setData(null);
      setLoading(false);
      return;
    }

    fetchData(true);
  }, [address, isConnected, fetchData]);

  const refetch = useCallback(() => {
    fetchData(false);
  }, [fetchData]);

  return { data, loading, error, refetch };
}
