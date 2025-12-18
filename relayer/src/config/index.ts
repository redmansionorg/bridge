import { env } from './env.js';

export const config = {
  // Database
  database: {
    url: env.DATABASE_URL,
  },

  // Arbitrum chain
  arbitrum: {
    rpcUrl: env.ARBITRUM_RPC_URL,
    wsUrl: env.ARBITRUM_WS_URL,
    chainId: env.ARBITRUM_CHAIN_ID,
    name: 'arbitrum',
  },

  // RMC chain
  rmc: {
    rpcUrl: env.RMC_RPC_URL,
    chainId: env.RMC_CHAIN_ID,
    name: 'rmc',
  },

  // Contracts
  contracts: {
    arbUsdcVault: env.ARB_USDC_VAULT_ADDRESS,
    usdr: env.USDR_ADDRESS,
  },

  // Relayer
  relayer: {
    privateKey: env.RELAYER_PRIVATE_KEY,
    maxGasPriceGwei: env.MAX_GAS_PRICE_GWEI,
  },

  // Limits (in USDC with 6 decimals)
  limits: {
    singleLimit: BigInt(env.SINGLE_LIMIT_USDC) * 1_000_000n,
    dailyLimit: BigInt(env.DAILY_LIMIT_USDC) * 1_000_000n,
  },

  // API
  api: {
    port: env.API_PORT,
    host: env.API_HOST,
  },

  // Monitoring
  monitoring: {
    logLevel: env.LOG_LEVEL,
    telegram: {
      botToken: env.TELEGRAM_BOT_TOKEN,
      chatId: env.TELEGRAM_CHAT_ID,
    },
  },

  // Processing
  processing: {
    requiredConfirmations: env.REQUIRED_CONFIRMATIONS,
    intervalMs: env.PROCESS_INTERVAL_MS,
    maxRetries: 5,
  },
} as const;

export type Config = typeof config;
