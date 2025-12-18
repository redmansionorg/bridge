"use client";

import { ResponsiveContainer, BarChart, Bar, Tooltip, Cell } from "recharts";

interface DataPoint {
  date: string;
  value: number;
}

interface MiniBarChartProps {
  data: DataPoint[];
  color?: string;
  height?: number;
}

export function MiniBarChart({
  data,
  color = "#8b5cf6",
  height = 40,
}: MiniBarChartProps) {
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

  // Find max value to highlight it
  const maxValue = Math.max(...data.map((d) => d.value));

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
          formatter={(value: number) => [value, "Users"]}
          labelFormatter={(label) => label}
        />
        <Bar dataKey="value" radius={[2, 2, 0, 0]}>
          {data.map((entry, index) => (
            <Cell
              key={`cell-${index}`}
              fill={entry.value === maxValue ? color : `${color}66`}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
