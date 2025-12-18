"use client";

import { useState, useEffect } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Coins,
  TrendingUp,
  Clock,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Info,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { useAccount, useBalance, useWriteContract, useWaitForTransactionReceipt, useReadContract, useSwitchChain } from "wagmi";
import { parseUnits, formatUnits } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { CONTRACTS, TOKENS } from "@/lib/constants/contracts";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useIcoStats, calculateProgress } from "@/hooks/useIcoStats";
import { useUserInvestment, formatRMH, formatUSDC } from "@/hooks/useUserInvestment";
import Link from "next/link";

// Simplified ABI for CrowdDeposit
const CROWD_DEPOSIT_ABI = [
  {
    name: "deposit",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [],
  },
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
    name: "getUserInfo",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "user", type: "address" }],
    outputs: [
      { name: "deposited", type: "uint256" },
      { name: "rmhAllocated", type: "uint256" },
      { name: "remainingAllowance", type: "uint256" },
    ],
  },
  {
    name: "isEligible",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "user", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "currentRound",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    name: "roundActive",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

const ERC20_ABI = [
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export default function ICOPage() {
  const { address, isConnected, chainId } = useAccount();
  const { switchChain } = useSwitchChain();
  const [amount, setAmount] = useState("");

  // Check if on correct network
  const isOnArbitrum = chainId === arbitrumSepolia.id;

  // Get ICO stats from Subgraph
  const { stats: icoStats, loading: icoLoading, error: icoError } = useIcoStats();

  // Get user investment data
  const {
    investment: userInvestment,
    vesting: userVesting,
    loading: userLoading,
    refetch: refetchUser
  } = useUserInvestment();

  // Get current round data from Subgraph (for investor count) and contract (for accurate raised amount)
  const currentRound = icoStats?.roundA;
  const roundInvestorCount = currentRound?.investorCount || 0;

  // Get USDC balance
  const { data: usdcBalance } = useBalance({
    address,
    token: TOKENS.USDC.address as `0x${string}`,
    chainId: arbitrumSepolia.id,
  });

  // Check USDC allowance for CrowdDeposit contract
  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: TOKENS.USDC.address as `0x${string}`,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: address ? [address, CONTRACTS.CROWD_DEPOSIT as `0x${string}`] : undefined,
    chainId: arbitrumSepolia.id,
    query: {
      enabled: !!address,
    },
  });

  // Get current round from contract
  const { data: contractCurrentRound } = useReadContract({
    address: CONTRACTS.CROWD_DEPOSIT as `0x${string}`,
    abi: CROWD_DEPOSIT_ABI,
    functionName: "currentRound",
    chainId: arbitrumSepolia.id,
  });

  // Get round config from contract (Round.A = 1)
  const { data: roundConfigData } = useReadContract({
    address: CONTRACTS.CROWD_DEPOSIT as `0x${string}`,
    abi: CROWD_DEPOSIT_ABI,
    functionName: "roundConfigs",
    args: [contractCurrentRound || 1], // Default to Round A
    chainId: arbitrumSepolia.id,
    query: {
      enabled: contractCurrentRound !== undefined && contractCurrentRound !== 0,
    },
  });

  // Get user info from contract
  const { data: userContractInfo, refetch: refetchUserInfo } = useReadContract({
    address: CONTRACTS.CROWD_DEPOSIT as `0x${string}`,
    abi: CROWD_DEPOSIT_ABI,
    functionName: "getUserInfo",
    args: address ? [address] : undefined,
    chainId: arbitrumSepolia.id,
    query: {
      enabled: !!address,
    },
  });

  // Check if user is eligible (whitelist check)
  const { data: isEligible } = useReadContract({
    address: CONTRACTS.CROWD_DEPOSIT as `0x${string}`,
    abi: CROWD_DEPOSIT_ABI,
    functionName: "isEligible",
    args: address ? [address] : undefined,
    chainId: arbitrumSepolia.id,
    query: {
      enabled: !!address,
    },
  });

  // Contract write hooks
  const { writeContract: approve, data: approveHash, isPending: isApproving } = useWriteContract();
  const { writeContract: invest, data: investHash, isPending: isInvesting } = useWriteContract();

  const { isLoading: isApproveConfirming, isSuccess: isApproveSuccess } = useWaitForTransactionReceipt({
    hash: approveHash,
  });

  const { isLoading: isInvestConfirming, isSuccess: isInvestSuccess } = useWaitForTransactionReceipt({
    hash: investHash,
  });

  // Refetch allowance after successful approval
  useEffect(() => {
    if (isApproveSuccess) {
      refetchAllowance();
    }
  }, [isApproveSuccess, refetchAllowance]);

  // Refetch user data after successful investment
  useEffect(() => {
    if (isInvestSuccess) {
      // Clear the amount input
      setAmount("");
      // Refetch contract data immediately
      refetchUserInfo();
      refetchAllowance();
      // Wait for Subgraph to index, then refetch
      setTimeout(() => refetchUser(), 5000);
    }
  }, [isInvestSuccess, refetchUser, refetchUserInfo, refetchAllowance]);

  const handleApprove = async () => {
    if (!amount) return;
    const amountBn = parseUnits(amount, TOKENS.USDC.decimals);

    approve({
      address: TOKENS.USDC.address as `0x${string}`,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [CONTRACTS.CROWD_DEPOSIT as `0x${string}`, amountBn],
    });
  };

  const handleInvest = async () => {
    if (!amount) return;
    const amountBn = parseUnits(amount, TOKENS.USDC.decimals);

    invest({
      address: CONTRACTS.CROWD_DEPOSIT as `0x${string}`,
      abi: CROWD_DEPOSIT_ABI,
      functionName: "deposit",
      args: [amountBn],
    });
  };

  // Get round config from contract, with fallbacks to Subgraph data or defaults
  // roundConfigData: [rate, cap, minDeposit, maxDeposit, raised, whitelistRequired]
  const roundRate = roundConfigData
    ? Number(roundConfigData[0]) / 1e18 // rate in RMH per USDC (18 decimals)
    : currentRound?.rate
      ? Number(currentRound.rate) / 1e18
      : 20;
  const roundTarget = roundConfigData
    ? Number(roundConfigData[1]) / 1e6 // cap in USDC
    : currentRound?.target
      ? Number(currentRound.target) / 1e6
      : 1000000;
  const roundRaised = roundConfigData
    ? Number(roundConfigData[4]) / 1e6 // raised in USDC (from contract - most accurate)
    : currentRound?.raised
      ? Number(currentRound.raised) / 1e6
      : 0;
  const minDeposit = roundConfigData
    ? Number(roundConfigData[2]) / 1e6 // minDeposit in USDC
    : 100;
  const maxDeposit = roundConfigData
    ? Number(roundConfigData[3]) / 1e6 // maxDeposit in USDC
    : 500000;
  const whitelistRequired = roundConfigData ? roundConfigData[5] : false;

  // Round status: check contract roundActive, fallback to Subgraph
  const roundStatus = contractCurrentRound && contractCurrentRound > 0
    ? "ACTIVE"
    : currentRound?.status || "INACTIVE";

  const isLoading = isApproving || isApproveConfirming || isInvesting || isInvestConfirming;
  const parsedAmount = amount ? parseFloat(amount) : 0;
  const parsedAmountBn = amount ? parseUnits(amount, TOKENS.USDC.decimals) : 0n;
  const rmhAmount = parsedAmount * roundRate;
  const hasInsufficientBalance = usdcBalance && parsedAmountBn > usdcBalance.value;

  // Get user's remaining allowance from contract
  const userRemainingAllowance = userContractInfo
    ? Number(userContractInfo[2]) / 1e6
    : maxDeposit;

  const isBelowMin = parsedAmount > 0 && parsedAmount < minDeposit;
  const isAboveMax = parsedAmount > maxDeposit;
  const exceedsRemainingAllowance = parsedAmount > userRemainingAllowance;

  // Calculate progress using contract data (roundRaised/roundTarget) instead of Subgraph
  const progress = roundTarget > 0 ? Math.min((roundRaised / roundTarget) * 100, 100) : 0;

  // Check if allowance is sufficient for the entered amount
  const hasEnoughAllowance = allowance !== undefined && parsedAmountBn > 0n && allowance >= parsedAmountBn;

  // User investment display values
  const userTotalInvested = userInvestment?.totalInvested
    ? Number(formatUSDC(userInvestment.totalInvested)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
  const userRMHAllocated = userVesting?.allocation
    ? Number(formatRMH(userVesting.allocation)).toLocaleString(undefined, { maximumFractionDigits: 0 })
    : "0";
  const userRMHClaimable = userVesting?.claimable
    ? Number(formatRMH(userVesting.claimable)).toLocaleString(undefined, { maximumFractionDigits: 0 })
    : "0";

  return (
    <MainLayout>
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Page Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Token Sale (ICO)</h1>
          <p className="text-muted-foreground mt-2">
            Invest in RMC ecosystem and receive RMH governance tokens
          </p>
        </div>

        {/* Loading State */}
        {icoLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* Warning banner if Subgraph has issues */}
            {icoError && (
              <div className="rounded-lg bg-yellow-500/10 border border-yellow-500/20 p-3 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-yellow-500 flex-shrink-0" />
                <p className="text-sm text-yellow-500">{icoError}</p>
              </div>
            )}

            {/* Round Status */}
            <div className="grid gap-4 md:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Current Round
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-bold">Round A</span>
                    <Badge
                      variant="default"
                      className={roundStatus === "ACTIVE" ? "bg-green-500" : "bg-gray-500"}
                    >
                      {roundStatus === "ACTIVE" ? "Active" : roundStatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {roundInvestorCount} investor{roundInvestorCount !== 1 ? "s" : ""}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Raised / Target
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    ${roundRaised.toLocaleString()} / ${roundTarget.toLocaleString()}
                  </div>
                  <Progress value={progress} className="mt-2" />
                  <p className="text-xs text-muted-foreground mt-1">{progress.toFixed(1)}% complete</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Exchange Rate
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">1:{roundRate}</div>
                  <p className="text-xs text-muted-foreground">USDC:RMH</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Investment Range
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    ${minDeposit} - ${maxDeposit.toLocaleString()}
                  </div>
                  <p className="text-xs text-muted-foreground">Per transaction</p>
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Investment Form */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Coins className="h-5 w-5" />
                    Invest in Round A
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Amount Input */}
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <label className="text-sm font-medium">Investment Amount (USDC)</label>
                      <div className="text-right text-sm text-muted-foreground space-y-0.5">
                        <div>Balance: {usdcBalance ? Number(formatUnits(usdcBalance.value, 6)).toLocaleString() : "0"}</div>
                        {allowance !== undefined && allowance > 0n && (
                          <div>Approved: <span className="text-green-500 font-medium">{Number(formatUnits(allowance, 6)).toLocaleString()}</span></div>
                        )}
                        {isConnected && userRemainingAllowance < maxDeposit && (
                          <div>Remaining Limit: <span className="text-blue-500 font-medium">${userRemainingAllowance.toLocaleString()}</span></div>
                        )}
                      </div>
                    </div>
                    <div className="relative">
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="Enter amount"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="pr-16"
                        disabled={roundStatus !== "ACTIVE"}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium">
                        USDC
                      </span>
                    </div>
                    {isBelowMin && (
                      <p className="text-sm text-destructive">
                        Minimum investment is ${minDeposit.toLocaleString()}
                      </p>
                    )}
                    {isAboveMax && (
                      <p className="text-sm text-destructive">
                        Maximum investment is ${maxDeposit.toLocaleString()}
                      </p>
                    )}
                    {!isAboveMax && exceedsRemainingAllowance && (
                      <p className="text-sm text-destructive">
                        Exceeds your remaining limit of ${userRemainingAllowance.toLocaleString()}
                      </p>
                    )}
                    {roundStatus !== "ACTIVE" && (
                      <p className="text-sm text-muted-foreground">
                        Round is not active. Investment is currently closed.
                      </p>
                    )}
                    {isConnected && whitelistRequired && isEligible === false && userRemainingAllowance > 0 && (
                      <p className="text-sm text-destructive">
                        Your address is not whitelisted for this round.
                      </p>
                    )}
                    {isConnected && userRemainingAllowance === 0 && (
                      <p className="text-sm text-destructive">
                        You have reached the maximum investment limit for this round.
                      </p>
                    )}
                    {hasInsufficientBalance && (
                      <p className="text-sm text-destructive">
                        Insufficient USDC balance
                      </p>
                    )}
                  </div>

                  {/* Preview */}
                  <div className="rounded-lg bg-muted p-4 space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">You will receive</span>
                      <span className="font-medium">{rmhAmount.toLocaleString()} RMH</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground flex items-center gap-1">
                        Vesting Schedule
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger>
                              <Info className="h-3 w-3" />
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>6 month cliff, 18 month linear vesting</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </span>
                      <span>6M cliff + 18M linear</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Fund allocation</span>
                      <span>40% Vault / 60% Treasury</span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  {!isConnected ? (
                    <div className="text-center py-4 text-muted-foreground">
                      Connect your wallet to invest
                    </div>
                  ) : !isOnArbitrum ? (
                    <div className="space-y-3">
                      <div className="rounded-lg bg-yellow-500/10 border border-yellow-500/20 p-4">
                        <div className="flex items-center gap-2 text-yellow-500">
                          <AlertCircle className="h-5 w-5" />
                          <span className="font-medium">Wrong Network</span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-2">
                          Please switch to Arbitrum Sepolia to invest
                        </p>
                      </div>
                      <Button
                        className="w-full"
                        size="lg"
                        onClick={() => switchChain({ chainId: arbitrumSepolia.id })}
                      >
                        Switch to Arbitrum Sepolia
                      </Button>
                    </div>
                  ) : roundStatus !== "ACTIVE" ? (
                    <div className="text-center py-4 text-muted-foreground">
                      Investment is currently closed
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {!hasEnoughAllowance ? (
                        <Button
                          className="w-full"
                          size="lg"
                          onClick={handleApprove}
                          disabled={!amount || isLoading || hasInsufficientBalance || isBelowMin || isAboveMax || exceedsRemainingAllowance || userRemainingAllowance === 0 || (whitelistRequired && isEligible === false && userRemainingAllowance > 0)}
                        >
                          {isApproving || isApproveConfirming ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Approving...
                            </>
                          ) : (
                            <>Step 1: Approve USDC</>
                          )}
                        </Button>
                      ) : (
                        <Button
                          className="w-full"
                          size="lg"
                          onClick={handleInvest}
                          disabled={!amount || isLoading || hasInsufficientBalance || isBelowMin || isAboveMax || exceedsRemainingAllowance || userRemainingAllowance === 0 || (whitelistRequired && isEligible === false && userRemainingAllowance > 0)}
                        >
                          {isInvesting || isInvestConfirming ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Investing...
                            </>
                          ) : (
                            <>Step 2: Invest Now</>
                          )}
                        </Button>
                      )}
                      {/* Show current step indicator */}
                      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                        <span className={hasEnoughAllowance ? "text-green-500" : ""}>
                          {hasEnoughAllowance ? "✓" : "1."} Approve
                        </span>
                        <span>→</span>
                        <span className={hasEnoughAllowance ? "" : "opacity-50"}>
                          2. Invest
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Success Message */}
                  {isInvestSuccess && (
                    <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-4">
                      <div className="flex items-center gap-2 text-green-500">
                        <CheckCircle2 className="h-5 w-5" />
                        <span className="font-medium">Investment Successful!</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-2">
                        Your RMH tokens have been allocated to your vesting schedule.
                      </p>
                      {investHash && (
                        <a
                          href={`https://sepolia.arbiscan.io/tx/${investHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-primary flex items-center gap-1 mt-2"
                        >
                          View transaction <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* My Investment */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <TrendingUp className="h-5 w-5" />
                      My Investment
                    </span>
                    {isConnected && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={refetchUser}
                        disabled={userLoading}
                      >
                        <RefreshCw className={`h-4 w-4 ${userLoading ? 'animate-spin' : ''}`} />
                      </Button>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {!isConnected ? (
                    <div className="text-center py-8 text-muted-foreground">
                      Connect wallet to view your investment
                    </div>
                  ) : userLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <>
                      <div className="space-y-4">
                        <div className="flex justify-between items-center p-4 rounded-lg bg-muted">
                          <div>
                            <p className="text-sm text-muted-foreground">Total Invested</p>
                            <p className="text-2xl font-bold">${userTotalInvested}</p>
                          </div>
                          <Coins className="h-8 w-8 text-muted-foreground" />
                        </div>

                        <div className="flex justify-between items-center p-4 rounded-lg bg-muted">
                          <div>
                            <p className="text-sm text-muted-foreground">RMH Allocated</p>
                            <p className="text-2xl font-bold">{userRMHAllocated} RMH</p>
                          </div>
                          <TrendingUp className="h-8 w-8 text-muted-foreground" />
                        </div>

                        <div className="flex justify-between items-center p-4 rounded-lg bg-muted">
                          <div>
                            <p className="text-sm text-muted-foreground">Claimable Now</p>
                            <p className="text-2xl font-bold">{userRMHClaimable} RMH</p>
                          </div>
                          <Clock className="h-8 w-8 text-muted-foreground" />
                        </div>
                      </div>

                      <Link href="/vesting">
                        <Button variant="outline" className="w-full">
                          View Vesting Details
                        </Button>
                      </Link>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Round Info */}
            <Card>
              <CardHeader>
                <CardTitle>Round Information</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <h4 className="font-medium">Round A Details</h4>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      <li>Target: ${roundTarget.toLocaleString()} USDC</li>
                      <li>Rate: 1 USDC = {roundRate} RMH</li>
                      <li>Min investment: ${minDeposit} USDC</li>
                      <li>Max investment: ${maxDeposit.toLocaleString()} USDC per transaction</li>
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-medium">Token Vesting</h4>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      <li>6 month cliff period</li>
                      <li>18 month linear vesting</li>
                      <li>Claim available monthly after cliff</li>
                      <li>Full unlock after 24 months</li>
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </MainLayout>
  );
}
