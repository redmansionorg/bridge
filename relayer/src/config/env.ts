import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  // Database
  DATABASE_URL: z.string(),

  // RPC URLs
  ARBITRUM_RPC_URL: z.string().url(),
  ARBITRUM_WS_URL: z.string().optional(),
  RMC_RPC_URL: z.string().url(),

  // Contract addresses
  ARB_USDC_VAULT_ADDRESS: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  USDR_ADDRESS: z.string().regex(/^0x[a-fA-F0-9]{40}$/),

  // Relayer wallet
  RELAYER_PRIVATE_KEY: z.string().min(1),

  // Limits
  SINGLE_LIMIT_USDC: z.string().transform(Number).default('100000'),
  DAILY_LIMIT_USDC: z.string().transform(Number).default('1000000'),

  // Gas
  MAX_GAS_PRICE_GWEI: z.string().transform(Number).default('50'),

  // API
  API_PORT: z.string().transform(Number).default('3001'),
  API_HOST: z.string().default('0.0.0.0'),

  // Monitoring
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),

  // Processing
  REQUIRED_CONFIRMATIONS: z.string().transform(Number).default('12'),
  PROCESS_INTERVAL_MS: z.string().transform(Number).default('10000'),

  // Chain IDs
  ARBITRUM_CHAIN_ID: z.string().transform(Number).default('421614'),
  RMC_CHAIN_ID: z.string().transform(Number).default('192'),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    console.error('Environment validation failed:');
    console.error(result.error.format());
    process.exit(1);
  }

  return result.data;
}

export const env = loadEnv();
