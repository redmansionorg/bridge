# RMC Bridge

A cross-chain bridge solution for transferring assets between Arbitrum and RMC Chain, with ICO participation and token vesting features.

## Project Structure

```
.
├── contracts/      # Smart contracts (Solidity/Foundry)
├── relayer/        # Cross-chain bridge relayer service
├── rmc-dapp/       # Frontend DApp (Next.js)
├── subgraphs/      # TheGraph subgraphs for indexing
└── docs/           # Documentation
```

## Components

### Contracts (`/contracts`)
Solidity smart contracts including:
- Bridge contracts for cross-chain transfers
- ICO/Crowdsale contracts
- Token vesting contracts
- RMH Token contract

### Relayer (`/relayer`)
Node.js service that:
- Monitors bridge events on both chains
- Relays transactions between Arbitrum and RMC Chain
- Handles mint/burn operations

### DApp (`/rmc-dapp`)
Next.js frontend application featuring:
- Dashboard with protocol statistics
- Cross-chain bridge interface
- ICO participation
- Token vesting claims
- Light/Dark theme support

### Subgraphs (`/subgraphs`)
TheGraph subgraphs for:
- Indexing bridge transactions
- Tracking ICO investments
- Monitoring token transfers

## Quick Start

### Prerequisites
- Node.js 20+
- Docker & Docker Compose
- Foundry (for contracts)

### Running the DApp
```bash
cd rmc-dapp
npm install
npm run dev
```

### Running with Docker
```bash
cd rmc-dapp
docker compose up --build
```

## Networks

| Network | Chain ID | RPC |
|---------|----------|-----|
| Arbitrum Sepolia | 421614 | https://sepolia-rollup.arbitrum.io/rpc |
| RMC Chain | 23518 | https://rpc.redmansion.xyz |

## License

All Rights Reserved
