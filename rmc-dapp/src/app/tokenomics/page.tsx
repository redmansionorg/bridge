"use client";

import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DonutChart } from "@/components/charts";
import {
  PieChart,
  Coins,
  Lock,
  Unlock,
  Clock,
  TrendingUp,
  Users,
  Building2,
  Sparkles,
  Shield,
} from "lucide-react";

// Simple chart data (compatible with DonutChart)
const CHART_DATA = [
  { name: "A轮 ICO", value: 20, color: "#3b82f6" },
  { name: "B轮 ICO", value: 20, color: "#8b5cf6" },
  { name: "技术团队", value: 20, color: "#ec4899" },
  { name: "创作激励", value: 10, color: "#f97316" },
  { name: "运营发展", value: 10, color: "#eab308" },
  { name: "社群建设", value: 10, color: "#22c55e" },
  { name: "生态储备", value: 10, color: "#64748b" },
];

// Token distribution data with detailed info
const TOKEN_DISTRIBUTION = [
  {
    name: "A轮 ICO",
    nameEn: "Round A ICO",
    value: 20,
    amount: "200,000,000",
    color: "#3b82f6",
    type: "Release",
    icon: Coins,
    description: "首轮公开募资，投资即释放",
    cliff: "无",
    vesting: "立即释放",
    unlockSchedule: "投资后立即100%释放",
  },
  {
    name: "B轮 ICO",
    nameEn: "Round B ICO",
    value: 20,
    amount: "200,000,000",
    color: "#8b5cf6",
    type: "Release",
    icon: Coins,
    description: "第二轮公开募资，投资即释放",
    cliff: "无",
    vesting: "立即释放",
    unlockSchedule: "投资后立即100%释放",
  },
  {
    name: "技术团队",
    nameEn: "Tech Team",
    value: 20,
    amount: "200,000,000",
    color: "#ec4899",
    type: "Cliff+Vesting",
    icon: Building2,
    description: "核心技术团队激励",
    cliff: "12个月",
    vesting: "36个月线性释放",
    unlockSchedule: "12个月锁定后，36个月内线性释放",
  },
  {
    name: "创作激励",
    nameEn: "Creator Rewards",
    value: 10,
    amount: "100,000,000",
    color: "#f97316",
    type: "Cliff+Vesting",
    icon: Sparkles,
    description: "内容创作者奖励池",
    cliff: "6个月",
    vesting: "24个月线性释放",
    unlockSchedule: "6个月锁定后，24个月内线性释放",
  },
  {
    name: "运营发展",
    nameEn: "Operations",
    value: 10,
    amount: "100,000,000",
    color: "#eab308",
    type: "Cliff+Vesting",
    icon: TrendingUp,
    description: "市场运营与业务发展",
    cliff: "6个月",
    vesting: "24个月线性释放",
    unlockSchedule: "6个月锁定后，24个月内线性释放",
  },
  {
    name: "社群建设",
    nameEn: "Community",
    value: 10,
    amount: "100,000,000",
    color: "#22c55e",
    type: "Cliff+Vesting",
    icon: Users,
    description: "社群活动与生态激励",
    cliff: "3个月",
    vesting: "18个月线性释放",
    unlockSchedule: "3个月锁定后，18个月内线性释放",
  },
  {
    name: "生态储备",
    nameEn: "Ecosystem Reserve",
    value: 10,
    amount: "100,000,000",
    color: "#64748b",
    type: "Lock",
    icon: Shield,
    description: "战略储备与应急基金",
    cliff: "24个月",
    vesting: "DAO治理决定",
    unlockSchedule: "24个月完全锁定，后续由DAO治理决定释放",
  },
];

const TOTAL_SUPPLY = "1,000,000,000";

export default function TokenomicsPage() {
  return (
    <MainLayout>
      <div className="space-y-8">
        {/* Page Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            <PieChart className="h-8 w-8" />
            RMH Tokenomics
          </h1>
          <p className="text-muted-foreground mt-2">
            RMH 代币经济模型与分配方案详情
          </p>
        </div>

        {/* Overview Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total Supply
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{TOTAL_SUPPLY}</div>
              <p className="text-xs text-muted-foreground">RMH Tokens</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                ICO Allocation
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">40%</div>
              <p className="text-xs text-muted-foreground">
                400,000,000 RMH (A轮 + B轮)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Vesting Period
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">3-48 Months</div>
              <p className="text-xs text-muted-foreground">
                根据分配类型不同
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Distribution Chart and Legend */}
        <Card>
          <CardHeader>
            <CardTitle>Token Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col lg:flex-row gap-8 items-center">
              {/* Donut Chart */}
              <div className="flex-shrink-0">
                <DonutChart
                  data={CHART_DATA}
                  centerValue="1B"
                  centerLabel="RMH"
                  size={280}
                />
              </div>

              {/* Legend */}
              <div className="flex-1 w-full">
                <div className="grid gap-3 sm:grid-cols-2">
                  {TOKEN_DISTRIBUTION.map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center gap-3 p-3 rounded-lg bg-muted/50"
                    >
                      <div
                        className="w-4 h-4 rounded-full flex-shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-sm">{item.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.amount} RMH
                        </div>
                      </div>
                      <div className="text-sm font-bold">{item.value}%</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Detailed Allocation Table */}
        <Card>
          <CardHeader>
            <CardTitle>Vesting Schedule Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {TOKEN_DISTRIBUTION.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.name}
                    className="border rounded-lg p-4 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex flex-col md:flex-row md:items-center gap-4">
                      {/* Icon and Name */}
                      <div className="flex items-center gap-3 md:w-48">
                        <div
                          className="p-2 rounded-lg"
                          style={{ backgroundColor: `${item.color}20` }}
                        >
                          <Icon
                            className="h-5 w-5"
                            style={{ color: item.color }}
                          />
                        </div>
                        <div>
                          <div className="font-medium">{item.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {item.nameEn}
                          </div>
                        </div>
                      </div>

                      {/* Amount */}
                      <div className="md:w-40">
                        <div className="text-sm text-muted-foreground">
                          Amount
                        </div>
                        <div className="font-medium">
                          {item.amount} RMH ({item.value}%)
                        </div>
                      </div>

                      {/* Type Badge */}
                      <div className="md:w-32">
                        <div className="text-sm text-muted-foreground mb-1">
                          Release Type
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${
                            item.type === "Release"
                              ? "bg-green-500/20 text-green-500"
                              : item.type === "Lock"
                                ? "bg-red-500/20 text-red-500"
                                : "bg-yellow-500/20 text-yellow-500"
                          }`}
                        >
                          {item.type === "Release" ? (
                            <Unlock className="h-3 w-3" />
                          ) : item.type === "Lock" ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {item.type}
                        </span>
                      </div>

                      {/* Cliff */}
                      <div className="md:w-24">
                        <div className="text-sm text-muted-foreground">
                          Cliff
                        </div>
                        <div className="font-medium">{item.cliff}</div>
                      </div>

                      {/* Vesting */}
                      <div className="flex-1">
                        <div className="text-sm text-muted-foreground">
                          Vesting
                        </div>
                        <div className="font-medium">{item.vesting}</div>
                      </div>
                    </div>

                    {/* Description */}
                    <div className="mt-3 pt-3 border-t">
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">
                          释放说明：
                        </span>
                        {item.unlockSchedule}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Release Types Explanation */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-green-500">
                <Unlock className="h-5 w-5" />
                Release
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                投资后立即释放，无锁定期。适用于ICO投资者，确保投资即可获得代币。
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-yellow-500">
                <Clock className="h-5 w-5" />
                Cliff + Vesting
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                先经过锁定期（Cliff），然后线性释放（Vesting）。适用于团队和长期激励，确保利益与项目发展绑定。
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-red-500">
                <Lock className="h-5 w-5" />
                Lock
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                完全锁定，释放由DAO治理决定。适用于生态储备金，作为战略储备和应急基金。
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </MainLayout>
  );
}
