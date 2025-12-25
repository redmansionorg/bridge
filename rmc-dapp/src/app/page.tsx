"use client";

import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowLeftRight,
  Coins,
  Wallet,
  TrendingUp,
  Users,
  DollarSign,
  Loader2,
  Landmark,
  Vault,
  CircleDollarSign,
  Scale,
} from "lucide-react";
import Link from "next/link";
import { useAccount } from "wagmi";
import { useBridgeStats, formatTokenAmount } from "@/hooks/useBridgeStats";
import { useDailyStats } from "@/hooks/useDailyStats";
import { useProtocolStats } from "@/hooks/useProtocolStats";
import {
  MiniAreaChart,
  MiniBarChart,
  ComparisonBarChart,
  ProgressBar,
} from "@/components/charts";
import { TokenomicsCard } from "@/components/tokenomics";

export default function DashboardPage() {
  const { isConnected } = useAccount();
  const { stats, loading: statsLoading } = useBridgeStats();
  const { tvlTrend, usersTrend, transactionsTrend, loading: dailyLoading } = useDailyStats(7);
  const { stats: protocolStats, loading: protocolLoading } = useProtocolStats();

  const loading = statsLoading || dailyLoading || protocolLoading;

  // Use protocol stats from contract (more accurate than Subgraph)
  const icoProgress = protocolStats?.icoProgress || 0;
  const icoRaised = protocolStats ? Number(protocolStats.icoRaisedFormatted) : 0;
  const icoTarget = protocolStats ? Number(protocolStats.icoTargetFormatted) : 1000000;

  return (
    <MainLayout>
      <div className="space-y-8">
        {/* Page Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-2">
            Welcome to RMC DApp - Bridge, Invest, and Manage your tokens
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* TVL Card with Area Chart */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Total Value Locked
              </CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    ${stats ? formatTokenAmount(stats.totalLocked) : "0.00"}
                  </div>
                  <p className="text-xs text-muted-foreground mb-2">USDC in Vault</p>
                  <MiniAreaChart data={tvlTrend} color="#3b82f6" height={50} />
                </>
              )}
            </CardContent>
          </Card>

          {/* ICO Progress Card with Progress Bar */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">ICO Progress</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">{icoProgress.toFixed(1)}%</div>
                  <p className="text-xs text-muted-foreground mb-2">
                    Round A {protocolStats?.roundActive ? "(Active)" : ""}
                  </p>
                  <ProgressBar
                    value={icoRaised}
                    max={icoTarget}
                    color="bg-green-500"
                    size="md"
                  />
                </>
              )}
            </CardContent>
          </Card>

          {/* Bridge Users Card with Bar Chart */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Bridge Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    {stats?.uniqueUsers || 0}
                  </div>
                  <p className="text-xs text-muted-foreground mb-2">Unique addresses</p>
                  <MiniBarChart data={usersTrend} color="#8b5cf6" height={50} />
                </>
              )}
            </CardContent>
          </Card>

          {/* Bridge Transactions Card with Comparison Chart */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Bridge Transactions
              </CardTitle>
              <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    {(stats?.totalDeposits || 0) + (stats?.totalWithdrawals || 0)}
                  </div>
                  <p className="text-xs text-muted-foreground mb-2">
                    <span className="text-green-500">{stats?.totalDeposits || 0}</span> deposits,{" "}
                    <span className="text-red-500">{stats?.totalWithdrawals || 0}</span> withdrawals
                  </p>
                  <ComparisonBarChart
                    data={transactionsTrend}
                    height={50}
                    depositColor="#22c55e"
                    withdrawalColor="#ef4444"
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Protocol Stats - USDR, Treasury, Liquidity, Collateral */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* USDR Circulating Supply */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">USDR Supply</CardTitle>
              <CircleDollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    {protocolStats ? Number(protocolStats.usdrTotalSupplyFormatted).toLocaleString(undefined, { maximumFractionDigits: 0 }) : "0"}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Total USDR on RMC Chain
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Treasury Balance */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Treasury</CardTitle>
              <Landmark className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    ${protocolStats ? Number(protocolStats.treasuryUsdcBalanceFormatted).toLocaleString(undefined, { maximumFractionDigits: 0 }) : "0"}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    USDC Balance (60% ICO)
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Liquidity Balance */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Liquidity</CardTitle>
              <Vault className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    ${protocolStats ? Number(protocolStats.liquidityUsdcBalanceFormatted).toLocaleString(undefined, { maximumFractionDigits: 0 }) : "0"}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    USDC for LP (40% ICO)
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Vault Utilization */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Collateral Ratio</CardTitle>
              <Scale className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              ) : (
                <>
                  <div className="text-2xl font-bold">
                    {protocolStats ? protocolStats.vaultUtilization.toFixed(1) : "0"}%
                  </div>
                  <p className="text-xs text-muted-foreground">
                    USDR / Bridge Vault
                  </p>
                  <div className="mt-2 w-full bg-muted rounded-full h-2">
                    <div
                      className={`h-2 rounded-full ${
                        (protocolStats?.vaultUtilization || 0) > 100
                          ? "bg-red-500"
                          : (protocolStats?.vaultUtilization || 0) > 80
                            ? "bg-yellow-500"
                            : "bg-green-500"
                      }`}
                      style={{ width: `${Math.min(protocolStats?.vaultUtilization || 0, 100)}%` }}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Quick Actions */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="flex flex-col hover:border-primary/50 transition-colors">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowLeftRight className="h-5 w-5 text-primary" />
                Cross-Chain Bridge
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <p className="text-sm text-muted-foreground flex-1">
                Bridge USDC from Arbitrum to RMC chain and get USDR stablecoin.
              </p>
              <Link href="/bridge" className="mt-4">
                <Button className="w-full">Go to Bridge</Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="flex flex-col hover:border-primary/50 transition-colors">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Coins className="h-5 w-5 text-primary" />
                Token Sale (ICO)
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <p className="text-sm text-muted-foreground flex-1">
                Invest USDC in the ICO to receive RMH governance tokens.
              </p>
              <Link href="/ico" className="mt-4">
                <Button className="w-full">Invest Now</Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="flex flex-col hover:border-primary/50 transition-colors">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-primary" />
                Token Vesting
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <p className="text-sm text-muted-foreground flex-1">
                View and claim your vested RMH tokens as they unlock.
              </p>
              <Link href="/vesting" className="mt-4">
                <Button className="w-full">View Vesting</Button>
              </Link>
            </CardContent>
          </Card>
        </div>

        {/* Tokenomics Section */}
        <TokenomicsCard />

        {/* Connection Status */}
        {!isConnected && (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center">
              <p className="text-muted-foreground mb-4">
                Connect your wallet to view your assets and interact with the
                DApp
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </MainLayout>
  );
}
