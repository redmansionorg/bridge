// Contract addresses on Arbitrum Sepolia
export const CONTRACTS = {
  // Arbitrum Sepolia
  ARB_USDC_VAULT: "0x241bab46ccd186eb71a3550a981462062e8d1938" as const,
  CROWD_DEPOSIT: "0xb346681834359635deee3d181ebf5933916fa27c" as const,
  RMH: "0x598cc923b050008b1bdbd6904fb2c974bd249d40" as const,
  INVESTOR_VESTING: "0x63cf588a08b9bd44572a394ffc12aa82dd22c5a1" as const,
  TEAM_VESTING: "0x39a2db0ec87fb37a355fc148880ccb25513a8d24" as const,
  MOCK_USDC: "0x16cc6de309789690c10431d8df6eb725d2effe71" as const,
} as const;

// Token addresses
export const TOKENS = {
  USDC: {
    address: "0x16cc6de309789690c10431d8df6eb725d2effe71" as const,
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    icon: "/images/tokens/usdc.svg",
  },
  USDR: {
    address: "0x241bAb46ccD186Eb71a3550a981462062E8d1938" as const, // RMC chain
    symbol: "USDR",
    name: "USD RMC",
    decimals: 6,
    icon: "/images/tokens/usdr.svg",
  },
  RMH: {
    address: "0x598cc923b050008b1bdbd6904fb2c974bd249d40" as const,
    symbol: "RMH",
    name: "RMC Holder",
    decimals: 18,
    icon: "/images/tokens/rmh.svg",
  },
} as const;

// Subgraph endpoints
export const SUBGRAPH = {
  BRIDGE: "https://api.studio.thegraph.com/query/1718697/rmc-bridge/v1.0.0",
  ICO: "https://api.studio.thegraph.com/query/1718697/rmc-ico/v1.1.0",
} as const;

// Relayer API endpoint
export const RELAYER_API = process.env.NEXT_PUBLIC_RELAYER_API_URL || "http://localhost:3031";
