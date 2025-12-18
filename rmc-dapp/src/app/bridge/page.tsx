"use client";

import { useState, useEffect } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeftRight,
  ArrowDown,
  ArrowUp,
  Loader2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Clock,
} from "lucide-react";
import { useAccount, useBalance, useWriteContract, useWaitForTransactionReceipt, useSwitchChain, useReadContract } from "wagmi";
import { parseUnits, formatUnits } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { CONTRACTS, TOKENS } from "@/lib/constants/contracts";
import { rmcChain } from "@/lib/wagmi/chains";
import { useBridgeHistory, BridgeTransaction } from "@/hooks/useBridgeHistory";

// Simplified ABI for deposit function
const VAULT_ABI = [
  {
    name: "deposit",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [{ name: "nonce", type: "uint256" }],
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

// ERC20Burnable ABI for USDR burn
const BURNABLE_ABI = [
  {
    name: "burn",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [],
  },
] as const;

// Helper function to format timestamp (handles both ISO string and unix timestamp)
function formatTime(timestamp: string | number): string {
  const date = typeof timestamp === 'string'
    ? new Date(timestamp)
    : new Date(timestamp * 1000);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

// Helper function to check if status is completed
function isStatusCompleted(status: string): boolean {
  return status === "COMPLETED";
}

// Helper function to get status display text
function getStatusText(status: string): string {
  switch (status) {
    case "COMPLETED": return "Completed";
    case "FAILED": return "Failed";
    case "EXECUTING": return "Executing";
    case "READY": return "Ready";
    case "CONFIRMING": return "Confirming";
    default: return "Pending";
  }
}

// Helper function to truncate tx hash
function truncateTxHash(hash: string): string {
  if (!hash) return "";
  return `${hash.slice(0, 6)}...${hash.slice(-4)}`;
}

export default function BridgePage() {
  const { address, isConnected, chainId } = useAccount();
  const [amount, setAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [direction, setDirection] = useState<"deposit" | "withdraw">("deposit");
  const { switchChain } = useSwitchChain();

  // Fetch bridge history
  const { data: bridgeHistory, isLoading: isLoadingHistory } = useBridgeHistory(address);

  // Get USDC balance on Arbitrum
  const { data: usdcBalance } = useBalance({
    address,
    token: TOKENS.USDC.address as `0x${string}`,
    chainId: arbitrumSepolia.id,
  });

  // Get USDR balance on RMC chain
  const { data: usdrBalance } = useBalance({
    address,
    token: TOKENS.USDR.address as `0x${string}`,
    chainId: rmcChain.id,
  });

  // Check USDC allowance for Vault contract
  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: TOKENS.USDC.address as `0x${string}`,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: address ? [address, CONTRACTS.ARB_USDC_VAULT as `0x${string}`] : undefined,
    chainId: arbitrumSepolia.id,
    query: {
      enabled: !!address,
    },
  });

  // Contract write hooks for deposit
  const { writeContract: approve, data: approveHash, isPending: isApproving } = useWriteContract();
  const { writeContract: deposit, data: depositHash, isPending: isDepositing } = useWriteContract();

  // Contract write hooks for withdraw (burn)
  const { writeContract: burn, data: burnHash, isPending: isBurning } = useWriteContract();

  const { isLoading: isApproveConfirming, isSuccess: isApproveSuccess } = useWaitForTransactionReceipt({
    hash: approveHash,
  });

  const { isLoading: isDepositConfirming, isSuccess: isDepositSuccess } = useWaitForTransactionReceipt({
    hash: depositHash,
  });

  const { isLoading: isBurnConfirming, isSuccess: isBurnSuccess } = useWaitForTransactionReceipt({
    hash: burnHash,
  });

  // Refetch allowance after successful approval
  useEffect(() => {
    if (isApproveSuccess) {
      refetchAllowance();
    }
  }, [isApproveSuccess, refetchAllowance]);

  // Check if on correct chain
  const isOnArbitrum = chainId === arbitrumSepolia.id;
  const isOnRMC = chainId === rmcChain.id;

  const handleApprove = async () => {
    if (!amount) return;
    const amountBn = parseUnits(amount, TOKENS.USDC.decimals);

    approve({
      address: TOKENS.USDC.address as `0x${string}`,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [CONTRACTS.ARB_USDC_VAULT as `0x${string}`, amountBn],
    });
  };

  const handleDeposit = async () => {
    if (!amount) return;
    const amountBn = parseUnits(amount, TOKENS.USDC.decimals);

    deposit({
      address: CONTRACTS.ARB_USDC_VAULT as `0x${string}`,
      abi: VAULT_ABI,
      functionName: "deposit",
      args: [amountBn],
    });
  };

  const handleMaxClick = () => {
    if (usdcBalance) {
      setAmount(formatUnits(usdcBalance.value, TOKENS.USDC.decimals));
    }
  };

  const handleWithdrawMaxClick = () => {
    if (usdrBalance) {
      setWithdrawAmount(formatUnits(usdrBalance.value, TOKENS.USDR.decimals));
    }
  };

  const handleBurn = async () => {
    if (!withdrawAmount) return;
    const amountBn = parseUnits(withdrawAmount, TOKENS.USDR.decimals);

    burn({
      address: TOKENS.USDR.address as `0x${string}`,
      abi: BURNABLE_ABI,
      functionName: "burn",
      args: [amountBn],
      chainId: rmcChain.id,
    });
  };

  const handleSwitchToRMC = () => {
    switchChain({ chainId: rmcChain.id });
  };

  const handleSwitchToArbitrum = () => {
    switchChain({ chainId: arbitrumSepolia.id });
  };

  const isLoading = isApproving || isApproveConfirming || isDepositing || isDepositConfirming;
  const isBurnLoading = isBurning || isBurnConfirming;
  const parsedAmount = amount ? parseUnits(amount, TOKENS.USDC.decimals) : 0n;
  const parsedWithdrawAmount = withdrawAmount ? parseUnits(withdrawAmount, TOKENS.USDR.decimals) : 0n;
  const hasInsufficientBalance = usdcBalance && parsedAmount > usdcBalance.value;
  const hasInsufficientUsdr = usdrBalance && parsedWithdrawAmount > usdrBalance.value;

  // Check if allowance is sufficient for the entered amount
  const hasEnoughAllowance = allowance !== undefined && parsedAmount > 0n && allowance >= parsedAmount;

  return (
    <MainLayout>
      <div className="max-w-2xl mx-auto space-y-8">
        {/* Page Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Cross-Chain Bridge</h1>
          <p className="text-muted-foreground mt-2">
            Bridge USDC between Arbitrum and RMC chain
          </p>
        </div>

        {/* Bridge Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5" />
              Bridge Tokens
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Direction Tabs */}
            <Tabs value={direction} onValueChange={(v) => setDirection(v as "deposit" | "withdraw")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="deposit">
                  Deposit (Arb → RMC)
                </TabsTrigger>
                <TabsTrigger value="withdraw">
                  Withdraw (RMC → Arb)
                </TabsTrigger>
              </TabsList>

              <TabsContent value="deposit" className="space-y-6 mt-6">
                {/* From Chain */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">From: Arbitrum Sepolia</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="pr-20"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs"
                          onClick={handleMaxClick}
                        >
                          MAX
                        </Button>
                        <span className="font-medium text-sm">USDC</span>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Balance: {usdcBalance ? formatUnits(usdcBalance.value, TOKENS.USDC.decimals) : "0"} USDC
                  </p>
                  {allowance !== undefined && allowance > 0n && (
                    <p className="text-xs text-muted-foreground">
                      Approved: <span className="text-green-500 font-medium">{formatUnits(allowance, TOKENS.USDC.decimals)}</span> USDC
                    </p>
                  )}
                </div>

                {/* Arrow */}
                <div className="flex justify-center">
                  <div className="p-2 rounded-full bg-muted">
                    <ArrowDown className="h-4 w-4" />
                  </div>
                </div>

                {/* To Chain */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">To: RMC Chain</label>
                  <div className="p-4 rounded-lg bg-muted">
                    <div className="flex justify-between items-center">
                      <span className="text-2xl font-bold">
                        {amount || "0.00"}
                      </span>
                      <span className="font-medium">USDR</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    1 USDC = 1 USDR (minus bridge fee)
                  </p>
                </div>

                {/* Fee Info */}
                <div className="rounded-lg bg-muted/50 p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Bridge Fee</span>
                    <span>0.1% (min 1 USDC)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Estimated Time</span>
                    <span>~5 minutes</span>
                  </div>
                </div>

                {/* Action Buttons */}
                {!isConnected ? (
                  <div className="text-center py-4 text-muted-foreground">
                    Connect your wallet to bridge tokens
                  </div>
                ) : (
                  <div className="space-y-3">
                    {!hasEnoughAllowance ? (
                      <Button
                        className="w-full"
                        size="lg"
                        onClick={handleApprove}
                        disabled={!amount || isLoading || hasInsufficientBalance}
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
                        onClick={handleDeposit}
                        disabled={!amount || isLoading || hasInsufficientBalance}
                      >
                        {isDepositing || isDepositConfirming ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Depositing...
                          </>
                        ) : (
                          <>Step 2: Deposit USDC</>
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
                        2. Deposit
                      </span>
                    </div>
                    {hasInsufficientBalance && (
                      <p className="text-sm text-destructive text-center">
                        Insufficient USDC balance
                      </p>
                    )}
                  </div>
                )}

                {/* Success Message */}
                {isDepositSuccess && (
                  <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-4">
                    <div className="flex items-center gap-2 text-green-500">
                      <CheckCircle2 className="h-5 w-5" />
                      <span className="font-medium">Deposit Successful!</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">
                      Your USDR will be minted on RMC chain shortly.
                    </p>
                    {depositHash && (
                      <a
                        href={`https://sepolia.arbiscan.io/tx/${depositHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary flex items-center gap-1 mt-2"
                      >
                        View transaction <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="withdraw" className="space-y-6 mt-6">
                {/* From Chain */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">From: RMC Chain</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={withdrawAmount}
                        onChange={(e) => setWithdrawAmount(e.target.value)}
                        className="pr-20"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs"
                          onClick={handleWithdrawMaxClick}
                        >
                          MAX
                        </Button>
                        <span className="font-medium text-sm">USDR</span>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Balance: {usdrBalance ? formatUnits(usdrBalance.value, TOKENS.USDR.decimals) : "0"} USDR
                  </p>
                </div>

                {/* Arrow */}
                <div className="flex justify-center">
                  <div className="p-2 rounded-full bg-muted">
                    <ArrowUp className="h-4 w-4" />
                  </div>
                </div>

                {/* To Chain */}
                <div className="space-y-2">
                  <label className="text-sm font-medium">To: Arbitrum Sepolia</label>
                  <div className="p-4 rounded-lg bg-muted">
                    <div className="flex justify-between items-center">
                      <span className="text-2xl font-bold">
                        {withdrawAmount || "0.00"}
                      </span>
                      <span className="font-medium">USDC</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    1 USDR = 1 USDC (no fee for withdrawals)
                  </p>
                </div>

                {/* Info */}
                <div className="rounded-lg bg-muted/50 p-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Withdrawal Fee</span>
                    <span>No fee</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Estimated Time</span>
                    <span>~10 minutes</span>
                  </div>
                </div>

                {/* Action Buttons */}
                {!isConnected ? (
                  <div className="text-center py-4 text-muted-foreground">
                    Connect your wallet to withdraw
                  </div>
                ) : !isOnRMC ? (
                  <div className="space-y-3">
                    <div className="rounded-lg bg-yellow-500/10 border border-yellow-500/20 p-4">
                      <div className="flex items-center gap-2 text-yellow-500">
                        <AlertCircle className="h-5 w-5" />
                        <span className="font-medium">Wrong Network</span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-2">
                        Please switch to RMC Chain to burn USDR
                      </p>
                    </div>
                    <Button
                      className="w-full"
                      size="lg"
                      onClick={handleSwitchToRMC}
                    >
                      Switch to RMC Chain
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Button
                      className="w-full"
                      size="lg"
                      onClick={handleBurn}
                      disabled={!withdrawAmount || isBurnLoading || hasInsufficientUsdr}
                    >
                      {isBurning || isBurnConfirming ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Burning USDR...
                        </>
                      ) : (
                        "Burn USDR"
                      )}
                    </Button>
                    {hasInsufficientUsdr && (
                      <p className="text-sm text-destructive text-center">
                        Insufficient USDR balance
                      </p>
                    )}
                  </div>
                )}

                {/* Success Message */}
                {isBurnSuccess && (
                  <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-4">
                    <div className="flex items-center gap-2 text-green-500">
                      <CheckCircle2 className="h-5 w-5" />
                      <span className="font-medium">Burn Successful!</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">
                      Your USDC will be unlocked on Arbitrum shortly. The relayer will process your withdrawal.
                    </p>
                    {burnHash && (
                      <a
                        href={`https://redmansion.io/tx/${burnHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary flex items-center gap-1 mt-2"
                      >
                        View transaction <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Bridge History */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Transactions</CardTitle>
          </CardHeader>
          <CardContent>
            {!isConnected ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>Connect your wallet to view history</p>
              </div>
            ) : isLoadingHistory ? (
              <div className="text-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                <p className="text-sm text-muted-foreground mt-2">Loading transactions...</p>
              </div>
            ) : bridgeHistory && bridgeHistory.length > 0 ? (
              <div className="space-y-3">
                {bridgeHistory.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-full ${
                        tx.type === "deposit"
                          ? "bg-green-500/10 text-green-500"
                          : "bg-blue-500/10 text-blue-500"
                      }`}>
                        {tx.type === "deposit" ? (
                          <ArrowDown className="h-4 w-4" />
                        ) : (
                          <ArrowUp className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {tx.type === "deposit" ? "Deposit" : "Withdraw"}
                          </span>
                          <Badge
                            variant={isStatusCompleted(tx.status) ? "default" : tx.status === "FAILED" ? "destructive" : "secondary"}
                            className="text-xs"
                          >
                            {isStatusCompleted(tx.status) ? (
                              <><CheckCircle2 className="h-3 w-3 mr-1" /> {getStatusText(tx.status)}</>
                            ) : tx.status === "FAILED" ? (
                              <><AlertCircle className="h-3 w-3 mr-1" /> {getStatusText(tx.status)}</>
                            ) : (
                              <><Clock className="h-3 w-3 mr-1" /> {getStatusText(tx.status)}</>
                            )}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {formatTime(tx.createdAt)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-medium">
                        {formatUnits(BigInt(tx.amount), 6)} {tx.type === "deposit" ? "USDC" : "USDC"}
                      </div>
                      <a
                        href={tx.type === "deposit"
                          ? `https://sepolia.arbiscan.io/tx/${tx.sourceTxHash}`
                          : tx.targetTxHash
                            ? `https://sepolia.arbiscan.io/tx/${tx.targetTxHash}`
                            : `https://redmansion.io/tx/${tx.sourceTxHash}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary flex items-center gap-1 justify-end hover:underline"
                      >
                        {truncateTxHash(tx.type === "deposit" ? tx.sourceTxHash : (tx.targetTxHash || tx.sourceTxHash))}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p>No bridge transactions yet</p>
                <p className="text-sm mt-2">
                  Your bridge history will appear here
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
