import { NextResponse } from "next/server";
import { createPublicClient, http, formatUnits } from "viem";

export const dynamic = "force-dynamic";

// RMC chain config
const rmcChain = {
  id: 192,
  name: "RMC Mainnet",
  nativeCurrency: { name: "RMC", symbol: "RMC", decimals: 18 },
  rpcUrls: { default: { http: ["https://redmansion.io/srpc"] } },
} as const;

// Arbitrum Sepolia config
const arbSepolia = {
  id: 421614,
  name: "Arbitrum Sepolia",
  nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://arb-sepolia.g.alchemy.com/v2/3IeBqh_MFLmKNBQDZYgW-"] } },
} as const;

// Contract addresses (Deployed: 2024-12-20)
const USDC_ADDRESS = "0x9Ea5828d71Bc6426867bc5046758351a6a16037f";
const TREASURY_ADDRESS = "0xe9c0d932921e479e695e8b6fd93cb4d2872f2261";  // 金库地址
const LIQUIDITY_ADDRESS = "0x8a68a3502a71333949f8c681a7208d20de6725db"; // 流动性钱包 (40%)
const VAULT_ADDRESS = "0x759d1071de023e631c2f5f48a01bda6d8147d488";     // Bridge Vault (v2 with totalBridgedAmount)
const USDR_ADDRESS = "0x883a580e1871238f30ff9eaffa4b5715cc1e5743";
const CROWD_DEPOSIT_ADDRESS = "0x347218cc6abaebe9b40822625435414aec89630b";

// ERC20 ABI
const ERC20_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "totalSupply",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

// CrowdDeposit ABI
const CROWD_DEPOSIT_ABI = [
  {
    name: "roundConfigs",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "round", type: "uint8" }],
    outputs: [
      { name: "rate", type: "uint256" },
      { name: "cap", type: "uint256" },
      { name: "minDeposit", type: "uint256" },
      { name: "maxDeposit", type: "uint256" },
      { name: "raised", type: "uint256" },
      { name: "whitelistRequired", type: "bool" },
    ],
  },
  {
    name: "roundActive",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

export async function GET() {
  try {
    // Create public clients
    const arbClient = createPublicClient({
      chain: arbSepolia,
      transport: http(),
    });

    const rmcClient = createPublicClient({
      chain: rmcChain,
      transport: http(),
    });

    // Fetch data in parallel
    const [treasuryBalance, liquidityBalance, vaultBalance, usdrSupply, roundConfig, roundActive] = await Promise.all([
      // Treasury USDC balance (60% ICO)
      arbClient.readContract({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [TREASURY_ADDRESS],
      }),
      // Liquidity USDC balance (40% ICO)
      arbClient.readContract({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [LIQUIDITY_ADDRESS],
      }),
      // Vault USDC balance (Bridge)
      arbClient.readContract({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [VAULT_ADDRESS],
      }),
      // USDR total supply on RMC
      rmcClient.readContract({
        address: USDR_ADDRESS,
        abi: ERC20_ABI,
        functionName: "totalSupply",
      }),
      // ICO round config
      arbClient.readContract({
        address: CROWD_DEPOSIT_ADDRESS,
        abi: CROWD_DEPOSIT_ABI,
        functionName: "roundConfigs",
        args: [1], // Round A
      }),
      // Round active status
      arbClient.readContract({
        address: CROWD_DEPOSIT_ADDRESS,
        abi: CROWD_DEPOSIT_ABI,
        functionName: "roundActive",
      }),
    ]);

    // Extract ICO data
    const icoRaised = roundConfig[4];
    const icoTarget = roundConfig[1];

    // Calculate ratios
    const icoProgress = icoTarget > 0n
      ? Number((icoRaised * 10000n) / icoTarget) / 100
      : 0;

    const vaultUtilization = vaultBalance > 0n
      ? Number((usdrSupply * 10000n) / vaultBalance) / 100
      : 0;

    return NextResponse.json({
      treasury: {
        balance: treasuryBalance.toString(),
        balanceFormatted: formatUnits(treasuryBalance, 6),
      },
      liquidity: {
        balance: liquidityBalance.toString(),
        balanceFormatted: formatUnits(liquidityBalance, 6),
      },
      vault: {
        balance: vaultBalance.toString(),
        balanceFormatted: formatUnits(vaultBalance, 6),
      },
      usdr: {
        totalSupply: usdrSupply.toString(),
        totalSupplyFormatted: formatUnits(usdrSupply, 6),
      },
      ico: {
        raised: icoRaised.toString(),
        raisedFormatted: formatUnits(icoRaised, 6),
        target: icoTarget.toString(),
        targetFormatted: formatUnits(icoTarget, 6),
        progress: icoProgress,
        roundActive: roundActive,
      },
      vaultUtilization,
    });
  } catch (error) {
    console.error("Failed to fetch protocol stats:", error);
    return NextResponse.json(
      { error: "Failed to fetch protocol stats" },
      { status: 500 }
    );
  }
}
