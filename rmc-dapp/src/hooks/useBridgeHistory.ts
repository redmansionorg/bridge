"use client";

import { useQuery } from "@tanstack/react-query";

export interface BridgeTransaction {
  id: string;
  type: "deposit" | "withdrawal";
  status: string;
  sourceChain: string;
  targetChain: string;
  sourceTxHash: string;
  targetTxHash?: string;
  amount: string;
  nonce: string;
  createdAt: string;
  completedAt?: string;
}

interface RelayerHistoryResponse {
  address: string;
  total: number;
  items: BridgeTransaction[];
}

async function fetchBridgeHistory(address: string): Promise<BridgeTransaction[]> {
  try {
    // Fetch from local API route (proxies to Relayer for accurate cross-chain status)
    const response = await fetch(`/api/bridge/history/${address.toLowerCase()}?limit=20`);

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const result: RelayerHistoryResponse = await response.json();
    return result.items || [];
  } catch (error) {
    console.error("Failed to fetch bridge history:", error);
    // Return empty array on error - user can retry
    return [];
  }
}

export function useBridgeHistory(address: string | undefined) {
  return useQuery({
    queryKey: ["bridgeHistory", address],
    queryFn: () => fetchBridgeHistory(address!),
    enabled: !!address,
    refetchInterval: 15000, // Refresh every 15 seconds for faster status updates
    staleTime: 5000,
  });
}
