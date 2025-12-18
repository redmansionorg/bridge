"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DonutChart } from "@/components/charts";
import { PieChart, ExternalLink } from "lucide-react";
import Link from "next/link";

// Token distribution data
const TOKEN_DISTRIBUTION = [
  { name: "A轮 ICO", value: 20, color: "#3b82f6", description: "Release" },
  { name: "B轮 ICO", value: 20, color: "#8b5cf6", description: "Release" },
  { name: "技术团队", value: 20, color: "#ec4899", description: "Cliff+Vesting" },
  { name: "创作激励", value: 10, color: "#f97316", description: "Cliff+Vesting" },
  { name: "运营发展", value: 10, color: "#eab308", description: "Cliff+Vesting" },
  { name: "社群建设", value: 10, color: "#22c55e", description: "Cliff+Vesting" },
  { name: "生态储备", value: 10, color: "#64748b", description: "Lock" },
];

const TOTAL_SUPPLY = "1,000,000,000";

export function TokenomicsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <PieChart className="h-5 w-5" />
            RMH Tokenomics
          </span>
          <span className="text-sm font-normal text-muted-foreground">
            Total Supply: {TOTAL_SUPPLY} RMH
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col md:flex-row gap-8 items-center">
          {/* Donut Chart */}
          <div className="flex-shrink-0">
            <DonutChart
              data={TOKEN_DISTRIBUTION}
              centerValue="1B"
              centerLabel="RMH"
              size={200}
            />
          </div>

          {/* Distribution List */}
          <div className="flex-1 w-full space-y-3">
            {TOKEN_DISTRIBUTION.map((item) => (
              <div key={item.name} className="flex items-center gap-3">
                {/* Color indicator */}
                <div
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {/* Name and description */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate">{item.name}</span>
                    <span className="text-xs text-muted-foreground">({item.description})</span>
                  </div>
                  {/* Progress bar */}
                  <div className="mt-1 w-full bg-muted rounded-full h-2">
                    <div
                      className="h-2 rounded-full transition-all"
                      style={{
                        width: `${item.value}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
                {/* Percentage */}
                <span className="text-sm font-medium w-12 text-right">{item.value}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Link to full tokenomics page */}
        <div className="mt-6 text-center">
          <Link href="/tokenomics">
            <Button variant="outline" size="sm">
              View Full Tokenomics
              <ExternalLink className="ml-2 h-3 w-3" />
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
