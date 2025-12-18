# RMC Relayer

Cross-chain bridge relayer service for Arbitrum <-> RMC.

## Overview

The Relayer monitors deposit events on Arbitrum's ArbUsdcVault contract and executes corresponding mint operations on RMC's USDR contract.

## Features

- Event listening (WebSocket + polling fallback)
- Block confirmation tracking
- Automatic retry on failure
- Daily/single transaction limits
- REST API for status queries
- Telegram alerts

## Quick Start

### Prerequisites

- Node.js 20+
- PostgreSQL 15+
- Docker (optional)

### Development Setup

```bash
# Install dependencies
npm install

# Generate Prisma client
npm run db:generate

# Create database and run migrations
npm run db:push

# Start development server
npm run dev
```

### Docker Setup

```bash
# Copy environment file
cp .env.example .env

# Edit .env with your configuration
vim .env

# Start services
docker-compose up -d

# View logs
docker-compose logs -f relayer
```

## Configuration

See `.env.example` for all configuration options.

Key settings:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `ARBITRUM_RPC_URL` | Arbitrum RPC endpoint |
| `RMC_RPC_URL` | RMC chain RPC endpoint |
| `ARB_USDC_VAULT_ADDRESS` | Vault contract on Arbitrum |
| `USDR_ADDRESS` | USDR contract on RMC |
| `RELAYER_PRIVATE_KEY` | Relayer wallet private key |
| `REQUIRED_CONFIRMATIONS` | Block confirmations before processing |

## API Endpoints

### Public

- `GET /api/health` - Health check
- `GET /api/health/detailed` - Detailed health with service status
- `GET /api/status/:txHash` - Query cross-chain status by tx hash
- `GET /api/history/:address` - User's cross-chain history
- `GET /api/pending` - Pending tasks count
- `GET /api/recent` - Recent tasks

### Admin

- `GET /api/admin/stats` - System statistics
- `GET /api/admin/failed` - Failed tasks list
- `POST /api/admin/retry/:taskId` - Retry a failed task
- `GET /api/admin/task/:taskId` - Task details

## Architecture

```
┌─────────────────┐         ┌─────────────────┐
│   Arbitrum      │         │      RMC        │
│                 │         │                 │
│  ArbUsdcVault   │         │      USDR       │
│   Deposited ────┼────────>├──── mint()      │
│                 │ Relayer │                 │
└─────────────────┘         └─────────────────┘
```

### Components

1. **Listener** - Monitors Arbitrum for Deposited events
2. **Processor** - Manages task states and confirmation tracking
3. **Executor** - Executes mint transactions on RMC
4. **API Server** - REST API for status queries

### Task States

```
PENDING → CONFIRMING → READY → EXECUTING → COMPLETED
                                    ↓
                                 FAILED
```

## License

MIT
