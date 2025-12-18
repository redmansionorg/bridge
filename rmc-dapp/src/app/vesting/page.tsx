"use client";

import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Wallet,
  Clock,
  Lock,
  Unlock,
  TrendingUp,
  Calendar,
  Loader2,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { useAccount, useWriteContract, useWaitForTransactionReceipt, useSwitchChain, useChainId } from "wagmi";
import { CONTRACTS } from "@/lib/constants/contracts";
import { useVestingData } from "@/hooks/useVestingData";
import { arbitrumSepolia } from "viem/chains";
import { formatUnits } from "viem";
import { useEffect } from "react";

// Vesting ABI for claiming
const VESTING_ABI = [
  {
    name: "claim",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
] as const;

export default function VestingPage() {
  const { isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const { data: vestingData, loading: vestingLoading, refetch } = useVestingData();

  // Check if on correct network
  const isWrongNetwork = isConnected && chainId !== arbitrumSepolia.id;

  // Extract vesting data
  const totalAllocation = vestingData?.allocation || 0n;
  const claimed = vestingData?.claimed || 0n;
  const claimable = vestingData?.claimable || 0n;
  const locked = vestingData?.locked || 0n;
  const vestingStarted = vestingData?.vestingStarted || false;
  const vestingDurationMonths = vestingData?.vestingDurationMonths || 12;

  // Contract write hooks for claiming
  const { writeContract: claim, data: claimHash, isPending: isClaiming } = useWriteContract();

  const { isLoading: isClaimConfirming, isSuccess: isClaimSuccess } = useWaitForTransactionReceipt({
    hash: claimHash,
  });

  // Refetch after successful claim
  useEffect(() => {
    if (isClaimSuccess) {
      refetch();
    }
  }, [isClaimSuccess, refetch]);

  const handleClaim = async () => {
    claim({
      address: CONTRACTS.INVESTOR_VESTING as `0x${string}`,
      abi: VESTING_ABI,
      functionName: "claim",
    });
  };

  const isLoading = vestingLoading || isClaiming || isClaimConfirming;
  const hasClaimable = claimable > 0n;
  const vestingProgress = totalAllocation > 0n
    ? Number((claimed * 10000n) / totalAllocation) / 100
    : 0;

  // Format amounts for display (RMH has 18 decimals)
  const formatAmount = (amount: bigint): string => {
    const formatted = formatUnits(amount, 18);
    return Number(formatted).toLocaleString(undefined, { maximumFractionDigits: 2 });
  };

  return (
    <MainLayout>
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Page Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Token Vesting</h1>
          <p className="text-muted-foreground mt-2">
            View and claim your vested RMH tokens
          </p>
        </div>

        {!isConnected ? (
          <Card>
            <CardContent className="py-16 text-center">
              <Wallet className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
              <p className="text-muted-foreground">
                Connect your wallet to view your vesting schedule
              </p>
            </CardContent>
          </Card>
        ) : isWrongNetwork ? (
          <Card className="border-yellow-500/50 bg-yellow-500/10">
            <CardContent className="py-8 text-center">
              <AlertTriangle className="h-12 w-12 mx-auto mb-4 text-yellow-500" />
              <h3 className="font-semibold text-lg mb-2">Wrong Network</h3>
              <p className="text-muted-foreground mb-4">
                Please switch to Arbitrum Sepolia to view and claim your vesting
              </p>
              <Button onClick={() => switchChain({ chainId: arbitrumSepolia.id })}>
                Switch to Arbitrum Sepolia
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Vesting Status Banner */}
            {!vestingStarted && totalAllocation > 0n && (
              <Card className="border-blue-500/50 bg-blue-500/10">
                <CardContent className="py-4">
                  <div className="flex items-center gap-3">
                    <Clock className="h-5 w-5 text-blue-500" />
                    <div>
                      <p className="font-medium">Vesting Not Started</p>
                      <p className="text-sm text-muted-foreground">
                        Token vesting will begin after ICO ends. Your allocation is secured.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Overview Stats */}
            <div className="grid gap-4 md:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    Total Allocation
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  ) : (
                    <div className="text-2xl font-bold">
                      {formatAmount(totalAllocation)} RMH
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    Claimed
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  ) : (
                    <div className="text-2xl font-bold text-green-500">
                      {formatAmount(claimed)} RMH
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <Unlock className="h-4 w-4" />
                    Claimable Now
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  ) : (
                    <div className="text-2xl font-bold text-primary">
                      {formatAmount(claimable)} RMH
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <Lock className="h-4 w-4" />
                    Still Locked
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  ) : (
                    <div className="text-2xl font-bold text-muted-foreground">
                      {formatAmount(locked > 0n ? locked : 0n)} RMH
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Vesting Progress */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Clock className="h-5 w-5" />
                    Vesting Progress
                  </span>
                  <Badge variant="outline">
                    {vestingProgress.toFixed(1)}% Claimed
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <Progress value={vestingProgress} className="h-3" />

                {totalAllocation === 0n ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No vesting allocation found</p>
                    <p className="text-sm mt-2">
                      Invest in the ICO to receive RMH tokens with vesting
                    </p>
                    <Button variant="outline" className="mt-4" asChild>
                      <a href="/ico">Go to ICO</a>
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="p-4 rounded-lg bg-muted">
                      <p className="text-sm text-muted-foreground">Vesting Start</p>
                      <p className="font-medium">
                        {vestingStarted ? "Started" : "After ICO Ends"}
                      </p>
                    </div>
                    <div className="p-4 rounded-lg bg-muted">
                      <p className="text-sm text-muted-foreground">Duration</p>
                      <p className="font-medium">
                        {vestingDurationMonths} months
                      </p>
                    </div>
                    <div className="p-4 rounded-lg bg-muted">
                      <p className="text-sm text-muted-foreground">Full Unlock</p>
                      <p className="font-medium">
                        {vestingStarted ? "In progress" : "TBD"}
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Claim Section */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Unlock className="h-5 w-5" />
                  Claim Tokens
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between p-4 rounded-lg bg-muted">
                  <div>
                    <p className="text-sm text-muted-foreground">Available to Claim</p>
                    <p className="text-3xl font-bold">{formatAmount(claimable)} RMH</p>
                  </div>
                  <Button
                    size="lg"
                    onClick={handleClaim}
                    disabled={!hasClaimable || isLoading || isClaiming || isClaimConfirming}
                  >
                    {isClaiming || isClaimConfirming ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        {isClaiming ? "Confirm in Wallet..." : "Claiming..."}
                      </>
                    ) : (
                      "Claim RMH"
                    )}
                  </Button>
                </div>

                {!hasClaimable && totalAllocation > 0n && (
                  <p className="text-sm text-muted-foreground text-center">
                    {!vestingStarted
                      ? "Vesting has not started yet. Tokens will be available after ICO ends."
                      : "No tokens available to claim right now. Check back as more tokens vest."}
                  </p>
                )}

                {/* Success Message */}
                {isClaimSuccess && (
                  <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-4">
                    <div className="flex items-center gap-2 text-green-500">
                      <CheckCircle2 className="h-5 w-5" />
                      <span className="font-medium">Claim Successful!</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">
                      Your RMH tokens have been sent to your wallet.
                    </p>
                    {claimHash && (
                      <a
                        href={`https://sepolia.arbiscan.io/tx/${claimHash}`}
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

            {/* Claim Summary */}
            <Card>
              <CardHeader>
                <CardTitle>Vesting Summary</CardTitle>
              </CardHeader>
              <CardContent>
                {totalAllocation === 0n ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No vesting allocation</p>
                    <p className="text-sm mt-2">
                      Participate in the ICO to receive RMH token allocation
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex justify-between items-center py-2 border-b">
                      <span className="text-muted-foreground">Total Allocation</span>
                      <span className="font-medium">{formatAmount(totalAllocation)} RMH</span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b">
                      <span className="text-muted-foreground">Already Claimed</span>
                      <span className="font-medium text-green-500">{formatAmount(claimed)} RMH</span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b">
                      <span className="text-muted-foreground">Available Now</span>
                      <span className="font-medium text-primary">{formatAmount(claimable)} RMH</span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b">
                      <span className="text-muted-foreground">Remaining Locked</span>
                      <span className="font-medium">{formatAmount(locked > 0n ? locked : 0n)} RMH</span>
                    </div>
                    <div className="flex justify-between items-center py-2">
                      <span className="text-muted-foreground">Vesting Status</span>
                      <Badge variant={vestingStarted ? "default" : "secondary"}>
                        {vestingStarted ? "Active" : "Not Started"}
                      </Badge>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </MainLayout>
  );
}
