import { NextResponse } from "next/server";
import { createPublicClient, http, formatUnits } from "viem";
import { arbitrumSepolia } from "viem/chains";

const INVESTOR_VESTING = "0x63cf588a08b9bd44572a394ffc12aa82dd22c5a1";

const VESTING_ABI = [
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
  {
    name: "vestingStarted",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "VESTING_DURATION",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ address: string }> }
) {
  try {
    const { address } = await params;

    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return NextResponse.json({ error: "Invalid address" }, { status: 400 });
    }

    const client = createPublicClient({
      chain: arbitrumSepolia,
      transport: http("https://arb-sepolia.g.alchemy.com/v2/3IeBqh_MFLmKNBQDZYgW-"),
    });

    // Fetch all data in parallel
    const [allocation, claimed, vestingStarted, vestingDuration] = await Promise.all([
      client.readContract({
        address: INVESTOR_VESTING,
        abi: VESTING_ABI,
        functionName: "allocations",
        args: [address as `0x${string}`],
      }),
      client.readContract({
        address: INVESTOR_VESTING,
        abi: VESTING_ABI,
        functionName: "claimed",
        args: [address as `0x${string}`],
      }),
      client.readContract({
        address: INVESTOR_VESTING,
        abi: VESTING_ABI,
        functionName: "vestingStarted",
      }),
      client.readContract({
        address: INVESTOR_VESTING,
        abi: VESTING_ABI,
        functionName: "VESTING_DURATION",
      }),
    ]);

    // Try to get claimable (may fail if vesting not started)
    let claimable = 0n;
    try {
      claimable = await client.readContract({
        address: INVESTOR_VESTING,
        abi: VESTING_ABI,
        functionName: "claimable",
        args: [address as `0x${string}`],
      });
    } catch {
      // claimable may revert if vesting not started
      claimable = 0n;
    }

    const locked = allocation - claimed - claimable;

    return NextResponse.json({
      allocation: allocation.toString(),
      allocationFormatted: formatUnits(allocation, 18),
      claimed: claimed.toString(),
      claimedFormatted: formatUnits(claimed, 18),
      claimable: claimable.toString(),
      claimableFormatted: formatUnits(claimable, 18),
      locked: (locked > 0n ? locked : 0n).toString(),
      lockedFormatted: formatUnits(locked > 0n ? locked : 0n, 18),
      vestingStarted,
      vestingDuration: vestingDuration.toString(),
      vestingDurationMonths: Math.round(Number(vestingDuration) / (30 * 24 * 60 * 60)),
    });
  } catch (error) {
    console.error("Failed to fetch vesting data:", error);
    return NextResponse.json(
      { error: "Failed to fetch vesting data" },
      { status: 500 }
    );
  }
}
