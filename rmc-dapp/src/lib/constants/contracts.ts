// Contract addresses (Updated: 2024-12-20)
export const CONTRACTS = {
  // Arbitrum Sepolia (Chain ID: 421614)
  ARB_USDC_VAULT: "0x759d1071de023e631c2f5f48a01bda6d8147d488" as const,
  CROWD_DEPOSIT: "0x347218cc6abaebe9b40822625435414aec89630b" as const,
  RMH: "0x441d600FEAc35Ea348c49780378D971486Aba12c" as const,
  INVESTOR_VESTING: "0x1422Dd5Ba94f1104eae994577eAb60bd60079861" as const,
  TEAM_VESTING: "0x27C5202F132CaCd381d95d36e063A9284965112e" as const,
  MOCK_USDC: "0x9Ea5828d71Bc6426867bc5046758351a6a16037f" as const,
} as const;

// RMC Chain 配置 (Chain ID: 192, BSC 兼容, EVM paris)
export const RMC_CHAIN = {
  id: 192,
  name: "RMC Mainnet",
  rpcUrl: "https://redmansion.io/srpc",
  blockExplorer: "https://redmansion.io",
  nativeCurrency: { name: "RMC", symbol: "RMC", decimals: 18 },
} as const;

// Wallet addresses
export const WALLETS = {
  TREASURY: "0xe9c0d932921e479e695e8b6fd93cb4d2872f2261" as const,    // 金库 (60% ICO)
  LIQUIDITY: "0x8a68a3502a71333949f8c681a7208d20de6725db" as const,  // 流动性 (40% ICO)
} as const;

// Token addresses
export const TOKENS = {
  USDC: {
    address: "0x9Ea5828d71Bc6426867bc5046758351a6a16037f" as const,
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    icon: "/images/tokens/usdc.svg",
  },
  USDR: {
    address: "0x883a580e1871238f30ff9eaffa4b5715cc1e5743" as const,
    chainId: 192,  // RMC Chain
    symbol: "USDR",
    name: "USD RMC",
    decimals: 6,
    icon: "/images/tokens/usdr.svg",
    explorer: "https://redmansion.io/address/0x883a580e1871238f30ff9eaffa4b5715cc1e5743",
  },
  RMH: {
    address: "0x441d600FEAc35Ea348c49780378D971486Aba12c" as const,
    symbol: "RMH",
    name: "RMC Holder",
    decimals: 18,
    icon: "/images/tokens/rmh.svg",
  },
} as const;

// Subgraph endpoints
export const SUBGRAPH = {
  BRIDGE: "https://api.studio.thegraph.com/query/1718697/rmc-bridge/v202512200408",
  ICO: "https://api.studio.thegraph.com/query/1718697/rmc-ico/v202512200520",
} as const;

// Relayer API endpoint
export const RELAYER_API = process.env.NEXT_PUBLIC_RELAYER_API_URL || "http://localhost:3031";
