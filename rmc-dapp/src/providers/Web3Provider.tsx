"use client";

import { useState, useEffect } from "react";
import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { wagmiConfig } from "@/lib/wagmi/config";
import { useTheme } from "next-themes";
import "@rainbow-me/rainbowkit/styles.css";

const queryClient = new QueryClient();

interface Web3ProviderProps {
  children: React.ReactNode;
}

// RainbowKit theme configuration
const rainbowKitThemeConfig = {
  accentColor: "#3b82f6",
  accentColorForeground: "white",
  borderRadius: "medium" as const,
};

export function Web3Provider({ children }: Web3ProviderProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Wait for mount to avoid hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  // Use dark theme as default during SSR, switch based on resolved theme after mount
  const currentTheme = mounted && resolvedTheme === "light"
    ? lightTheme(rainbowKitThemeConfig)
    : darkTheme(rainbowKitThemeConfig);

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          theme={currentTheme}
          locale="en"
        >
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
