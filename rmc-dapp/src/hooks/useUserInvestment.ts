"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useAccount, useReadContract } from "wagmi";
import { SUBGRAPH, CONTRACTS } from "@/lib/constants/contracts";
import { formatUnits } from "viem";
import { arbitrumSepolia } from "viem/chains";

interface UserInvestment {
  totalInvested: string;
  totalRMHAllocated: string;
  roundAAmount: string;
  roundBAmount: string;
}

interface VestingInfo {
  allocation: bigint;
  claimed: bigint;
  claimable: bigint;
}

interface UserInvestmentResult {
  investment: UserInvestment | null;
  vesting: VestingInfo | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

// Investor Vesting ABI
const INVESTOR_VESTING_ABI = [
  {
    name: "allocations",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "investor", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "claimed",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "investor", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "claimable",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "investor", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export function useUserInvestment(): UserInvestmentResult {
  const { address, isConnected } = useAccount();
  const [investment, setInvestment] = useState<UserInvestment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastSuccessfulInvestment = useRef<UserInvestment | null>(null);
  const isFetching = useRef(false);

  // Read vesting allocation from contract (always query Arbitrum Sepolia)
  const { data: allocation, refetch: refetchAllocation } = useReadContract({
    address: CONTRACTS.INVESTOR_VESTING as `0x${string}`,
    abi: INVESTOR_VESTING_ABI,
    functionName: "allocations",
    args: address ? [address] : undefined,
    chainId: arbitrumSepolia.id,
    query: { enabled: !!address },
  });

  // Read claimed amount from contract
  const { data: claimed, refetch: refetchClaimed } = useReadContract({
    address: CONTRACTS.INVESTOR_VESTING as `0x${string}`,
    abi: INVESTOR_VESTING_ABI,
    functionName: "claimed",
    args: address ? [address] : undefined,
    chainId: arbitrumSepolia.id,
    query: { enabled: !!address },
  });

  // Read claimable amount from contract (may fail if vesting not started)
  const { data: claimable, refetch: refetchClaimable } = useReadContract({
    address: CONTRACTS.INVESTOR_VESTING as `0x${string}`,
    abi: INVESTOR_VESTING_ABI,
    functionName: "claimable",
    args: address ? [address] : undefined,
    chainId: arbitrumSepolia.id,
    query: { enabled: !!address },
  });

  // Build vesting object - check for both undefined and null
  const vesting: VestingInfo | null =
    allocation != null
      ? {
          allocation: allocation as bigint,
          claimed: (claimed as bigint) ?? 0n,
          claimable: (claimable as bigint) ?? 0n,
        }
      : null;

  const fetchInvestment = useCallback(async (showLoading = true) => {
    if (!isConnected || !address || isFetching.current) {
      return;
    }

    isFetching.current = true;

    try {
      if (showLoading && !lastSuccessfulInvestment.current) {
        setLoading(true);
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const query = `
        query GetInvestor($id: ID!) {
          investor(id: $id) {
            id
            totalAmount
            totalRMH
            roundAAmount
            roundBAmount
          }
        }
      `;

      const response = await fetch(SUBGRAPH.ICO, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          variables: { id: address.toLowerCase() },
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const data = await response.json();

      if (data.errors) {
        throw new Error(data.errors[0].message);
      }

      const investor = data.data?.investor;
      const newInvestment: UserInvestment = investor
        ? {
            totalInvested: investor.totalAmount,
            totalRMHAllocated: investor.totalRMH,
            roundAAmount: investor.roundAAmount,
            roundBAmount: investor.roundBAmount,
          }
        : {
            totalInvested: "0",
            totalRMHAllocated: "0",
            roundAAmount: "0",
            roundBAmount: "0",
          };

      setInvestment(newInvestment);
      lastSuccessfulInvestment.current = newInvestment;
      setError(null);
    } catch (err) {
      console.warn("Failed to fetch user investment:", err);
      // Use cached data if available
      if (lastSuccessfulInvestment.current) {
        setInvestment(lastSuccessfulInvestment.current);
      }
      // Don't set error state to avoid breaking UI
    } finally {
      setLoading(false);
      isFetching.current = false;
    }
  }, [address, isConnected]);

  // Initial fetch
  useEffect(() => {
    if (!isConnected || !address) {
      setInvestment(null);
      setLoading(false);
      return;
    }

    fetchInvestment(true);
  }, [address, isConnected, fetchInvestment]);

  const refetch = useCallback(() => {
    // Refetch contract data
    refetchAllocation();
    refetchClaimed();
    refetchClaimable();
    // Refetch Subgraph data
    fetchInvestment(false);
  }, [fetchInvestment, refetchAllocation, refetchClaimed, refetchClaimable]);

  return { investment, vesting, loading, error, refetch };
}

// Helper function to format RMH amount (18 decimals)
export function formatRMH(amount: string | bigint): string {
  const value = typeof amount === "string" ? BigInt(amount) : amount;
  return formatUnits(value, 18);
}

// Helper function to format USDC amount (6 decimals)
export function formatUSDC(amount: string): string {
  return formatUnits(BigInt(amount), 6);
}
