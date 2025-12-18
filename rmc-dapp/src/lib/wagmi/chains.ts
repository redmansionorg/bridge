import { defineChain } from "viem";
import { arbitrumSepolia } from "viem/chains";

// Custom RMC Chain definition
export const rmcChain = defineChain({
  id: 192,
  name: "RMC Mainnet",
  nativeCurrency: {
    name: "RMC",
    symbol: "RMC",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ["https://redmansion.io/srpc"],
    },
  },
  blockExplorers: {
    default: {
      name: "RMC Explorer",
      url: "https://redmansion.io",
    },
  },
});

// Export both chains
export const supportedChains = [arbitrumSepolia, rmcChain] as const;

// Chain IDs
export const CHAIN_IDS = {
  ARBITRUM_SEPOLIA: arbitrumSepolia.id,
  RMC: rmcChain.id,
} as const;
