"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Tooltip,
  Legend,
} from "recharts";

interface DataPoint {
  date: string;
  deposits: number;
  withdrawals: number;
}

interface ComparisonBarChartProps {
  data: DataPoint[];
  height?: number;
  depositColor?: string;
  withdrawalColor?: string;
}

export function ComparisonBarChart({
  data,
  height = 40,
  depositColor = "#22c55e",
  withdrawalColor = "#ef4444",
}: ComparisonBarChartProps) {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-muted-foreground text-xs"
        style={{ height }}
      >
        No data
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--popover))",
            border: "1px solid hsl(var(--border))",
            borderRadius: "6px",
            fontSize: "12px",
          }}
          labelStyle={{ color: "hsl(var(--popover-foreground))" }}
          formatter={(value: number, name: string) => [
            value,
            name === "deposits" ? "Deposits" : "Withdrawals",
          ]}
          labelFormatter={(label) => label}
        />
        <Bar
          dataKey="deposits"
          fill={depositColor}
          radius={[2, 2, 0, 0]}
          stackId="stack"
        />
        <Bar
          dataKey="withdrawals"
          fill={withdrawalColor}
          radius={[2, 2, 0, 0]}
          stackId="stack"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
