# RMC Smart Contracts

Cross-chain bridge and ICO contracts for the RMC ecosystem.

## Contracts

### On Arbitrum
- **ArbUsdcVault.sol** - USDC lock vault for cross-chain bridge
- **CrowdDeposit.sol** - ICO contract for A/B funding rounds
- **RMH.sol** - Governance token with ERC20Votes
- **RMHInvestorVesting.sol** - Investor token vesting (1 year linear)
- **RMHTeamVesting.sol** - Team token vesting (6 month cliff + 5 year linear)

### On RMC Chain
- **USDR.sol** - Stablecoin with ERC-3009, multi-sig mint

## Setup

```bash
# Install dependencies
forge install OpenZeppelin/openzeppelin-contracts

# Build
forge build

# Test
forge test

# Test with verbosity
forge test -vvv
```

## Environment Variables

Create `.env` file:

```env
# RPC URLs
ARBITRUM_RPC_URL=https://arb1.arbitrum.io/rpc
ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
RMC_RPC_URL=<your-rmc-rpc>
RMC_TESTNET_RPC_URL=<your-rmc-testnet-rpc>

# API Keys
ARBISCAN_API_KEY=<your-arbiscan-key>

# Deployer
PRIVATE_KEY=<your-private-key>
```

## Deployment

See `script/` directory for deployment scripts.

## Architecture

```
Arbitrum                          RMC Chain
┌─────────────────────┐          ┌─────────────────────┐
│   ArbUsdcVault      │◄────────►│      USDR           │
│   (Lock USDC)       │  Relayer │   (Mint/Burn)       │
└─────────────────────┘          └─────────────────────┘
         ▲
         │
┌─────────────────────┐
│   CrowdDeposit      │
│   (ICO A/B)         │
│   40% → Vault       │
│   60% → Treasury    │
└─────────────────────┘
         │
         ▼
┌─────────────────────┐
│   RMHInvestorVesting│
│   (1 year linear)   │
└─────────────────────┘
         │
         ▼
┌─────────────────────┐
│      RMH Token      │
│   (100M supply)     │
│   ERC20Votes        │
└─────────────────────┘
```

## Security

- All contracts use OpenZeppelin's battle-tested implementations
- AccessControl for role-based permissions
- ReentrancyGuard on all external functions
- Pausable for emergency stops
- Multi-sig support for production deployment

## License

MIT
