"use client";

import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { arbitrumSepolia } from "viem/chains";
import { rmcChain } from "./chains";
import { http } from "wagmi";

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "demo";

export const wagmiConfig = getDefaultConfig({
  appName: "RMC DApp",
  projectId,
  chains: [arbitrumSepolia, rmcChain],
  transports: {
    [arbitrumSepolia.id]: http(
      process.env.NEXT_PUBLIC_ARBITRUM_RPC_URL ||
        "https://sepolia-rollup.arbitrum.io/rpc"
    ),
    [rmcChain.id]: http("https://redmansion.io/srpc"),
  },
  ssr: true,
});
