# RMC Workshop 配置参考文档

本文档列出所有需要在部署到新网络时修改的配置项。

---

## 1. rmc-dapp (前端)

### 1.1 环境变量文件: `.env.local`

```bash
# RPC URLs
NEXT_PUBLIC_ARBITRUM_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
NEXT_PUBLIC_RMC_RPC_URL=https://redmansion.io/srpc

# WalletConnect
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=your_project_id

# Subgraph URLs
NEXT_PUBLIC_BRIDGE_SUBGRAPH_URL=https://api.studio.thegraph.com/query/1718697/rmc-bridge/v1.0.0
NEXT_PUBLIC_ICO_SUBGRAPH_URL=https://api.studio.thegraph.com/query/1718697/rmc-ico/v1.1.0

# Contract Addresses (Arbitrum Sepolia)
NEXT_PUBLIC_ARB_USDC_VAULT=0x241bab46ccd186eb71a3550a981462062e8d1938
NEXT_PUBLIC_CROWD_DEPOSIT=0xb346681834359635deee3d181ebf5933916fa27c
NEXT_PUBLIC_RMH=0x598cc923b050008b1bdbd6904fb2c974bd249d40
NEXT_PUBLIC_INVESTOR_VESTING=0x63cf588a08b9bd44572a394ffc12aa82dd22c5a1
NEXT_PUBLIC_TEAM_VESTING=0x39a2db0ec87fb37a355fc148880ccb25513a8d24
NEXT_PUBLIC_MOCK_USDC=0x16cc6de309789690c10431d8df6eb725d2effe71

# Token Addresses
NEXT_PUBLIC_USDC_ADDRESS=0x16cc6de309789690c10431d8df6eb725d2effe71
NEXT_PUBLIC_USDR_ADDRESS=0x241bAb46ccD186Eb71a3550a981462062E8d1938
NEXT_PUBLIC_RMH_ADDRESS=0x598cc923b050008b1bdbd6904fb2c974bd249d40

# Chain Config
NEXT_PUBLIC_RMC_CHAIN_ID=192
NEXT_PUBLIC_ARBITRUM_CHAIN_ID=421614

# Explorer URLs
NEXT_PUBLIC_RMC_EXPLORER_URL=https://redmansion.io
NEXT_PUBLIC_ARBITRUM_EXPLORER_URL=https://sepolia.arbiscan.io
```

### 1.2 必须在代码中修改的配置

| 文件 | 配置项 | 当前值 | 说明 |
|------|--------|--------|------|
| `src/lib/wagmi/chains.ts` | RMC Chain ID | `192` | 自定义链 ID |
| `src/lib/wagmi/chains.ts` | RMC RPC URL | `https://redmansion.io/srpc` | RPC 端点 |
| `src/lib/wagmi/chains.ts` | RMC Explorer URL | `https://redmansion.io` | 区块浏览器 |
| `src/lib/wagmi/chains.ts` | Native Currency | `RMC` | 原生代币符号 |
| `src/lib/constants/contracts.ts` | 所有合约地址 | 见上方 | 合约地址 |
| `src/lib/constants/contracts.ts` | Subgraph URLs | 见上方 | Subgraph 端点 |

---

## 2. relayer (中继器)

### 2.1 环境变量文件: `.env`

```bash
# Database
DATABASE_URL="postgresql://relayer:relayer123@localhost:5434/rmc_relayer"

# RPC URLs
ARBITRUM_RPC_URL="https://arb-sepolia.g.alchemy.com/v2/YOUR_KEY"
ARBITRUM_WS_URL=""
RMC_RPC_URL="https://redmansion.io/srpc"

# Contract Addresses
ARB_USDC_VAULT_ADDRESS="0x241bAb46ccD186Eb71a3550a981462062E8d1938"
USDR_ADDRESS="0x241bAb46ccD186Eb71a3550a981462062E8d1938"

# Relayer Wallet
RELAYER_PRIVATE_KEY="0x..."

# Limits (in USDC, without decimals)
SINGLE_LIMIT_USDC="100000"
DAILY_LIMIT_USDC="1000000"

# Gas Configuration
MAX_GAS_PRICE_GWEI="50"

# API Server
API_PORT="3031"
API_HOST="0.0.0.0"

# Monitoring
LOG_LEVEL="info"
TELEGRAM_BOT_TOKEN=""
TELEGRAM_CHAT_ID=""

# Processing
REQUIRED_CONFIRMATIONS="12"
PROCESS_INTERVAL_MS="10000"

# Subgraph URLs (需要添加)
BRIDGE_SUBGRAPH_URL="https://api.studio.thegraph.com/query/1718697/rmc-bridge/v1.0.0"
ICO_SUBGRAPH_URL="https://api.studio.thegraph.com/query/1718697/rmc-ico/v1.1.0"
```

### 2.2 必须在代码中修改的配置

| 文件 | 配置项 | 当前值 | 说明 |
|------|--------|--------|------|
| `src/config/index.ts:13` | Arbitrum Chain ID | `421614` | Arbitrum Sepolia |
| `src/config/index.ts:20` | RMC Chain ID | `192` | RMC 链 ID |
| `src/services/stats-aggregator.ts:21-22` | Subgraph URLs | 硬编码 | **需要迁移到 .env** |

---

## 3. subgraphs (子图)

### 3.1 rmc-bridge/subgraph.yaml

```yaml
dataSources:
  - kind: ethereum
    name: ArbUsdcVault
    network: arbitrum-sepolia          # 修改为目标网络
    source:
      address: "0x241bab46ccd186eb71a3550a981462062e8d1938"  # Vault 合约地址
      startBlock: 222735535            # 部署区块
```

### 3.2 rmc-ico/subgraph.yaml

```yaml
dataSources:
  - name: CrowdDeposit
    network: arbitrum-sepolia
    source:
      address: "0xb346681834359635deee3d181ebf5933916fa27c"
      startBlock: 222735535

  - name: RMH
    network: arbitrum-sepolia
    source:
      address: "0x598cc923b050008b1bdbd6904fb2c974bd249d40"
      startBlock: 222735535

  - name: RMHInvestorVesting
    network: arbitrum-sepolia
    source:
      address: "0x63cf588a08b9bd44572a394ffc12aa82dd22c5a1"
      startBlock: 222735535

  - name: RMHTeamVesting
    network: arbitrum-sepolia
    source:
      address: "0x39a2db0ec87fb37a355fc148880ccb25513a8d24"
      startBlock: 222735535
```

### 3.3 Subgraph 部署后 URL 格式
```
https://api.studio.thegraph.com/query/{SUBGRAPH_ID}/{SUBGRAPH_NAME}/{VERSION}
```

---

## 4. contracts (智能合约)

### 4.1 环境变量文件: `.env`

```bash
# Deployer Wallet
PRIVATE_KEY=0x...

# RPC URLs
ARBITRUM_RPC_URL=https://arb-mainnet.g.alchemy.com/v2/YOUR_KEY
ARBITRUM_SEPOLIA_RPC_URL=https://arb-sepolia.g.alchemy.com/v2/YOUR_KEY
RMC_RPC_URL=https://redmansion.io/srpc
RMC_TESTNET_RPC_URL=https://redmansion.io/srpc
LOCAL_RPC_URL=http://anvil:8545

# Contract Addresses (部署后填写)
USDC_ADDRESS=0x...
RMH_ADDRESS=0x...
A_ROUND_VESTING_ADDRESS=0x...
B_ROUND_VESTING_ADDRESS=0x...
TEAM_VESTING_ADDRESS=0x...
VAULT_ADDRESS=0x...
CROWD_DEPOSIT_ADDRESS=0x...
USDR_ADDRESS=0x...

# Admin Addresses
ADMIN_ADDRESS=0x...
TREASURY_ADDRESS=0x...
RELAYER_ADDRESS=0x...

# API Keys
ARBISCAN_API_KEY=...
ETHERSCAN_API_KEY=...
```

### 4.2 必须在代码中修改的配置

| 文件 | 配置项 | 当前值 | 说明 |
|------|--------|--------|------|
| `script/DeployArbitrum.s.sol:31` | USDC_ARBITRUM | `0xaf88d065e77c8cC2239327C5EDb3A432268e5831` | 主网 USDC 地址 |

---

## 5. 部署到新网络的检查清单

### 5.1 合约部署
- [ ] 更新 `contracts/.env` 中的 RPC URL 和私钥
- [ ] 更新部署脚本中的 USDC 地址（如果使用官方 USDC）
- [ ] 运行部署脚本
- [ ] 记录所有新合约地址

### 5.2 Subgraph 部署
- [ ] 更新 `subgraph.yaml` 中的 network 名称
- [ ] 更新所有合约地址
- [ ] 更新 startBlock 为部署区块
- [ ] 部署 Subgraph 并记录新 URL

### 5.3 Relayer 配置
- [ ] 更新 `relayer/.env` 中的所有配置
- [ ] 更新 `src/config/index.ts` 中的 Chain ID
- [ ] 更新 `src/services/stats-aggregator.ts` 中的 Subgraph URL

### 5.4 前端配置
- [ ] 更新 `rmc-dapp/.env.local`
- [ ] 更新 `src/lib/wagmi/chains.ts` 中的链配置
- [ ] 更新 `src/lib/constants/contracts.ts` 中的地址和 URL
- [ ] 重新构建 Docker 镜像

---

## 6. 当前测试网配置汇总

| 参数 | 值 |
|------|-----|
| **Arbitrum Sepolia Chain ID** | 421614 |
| **RMC Chain ID** | 192 |
| **Arbitrum RPC** | https://sepolia-rollup.arbitrum.io/rpc |
| **RMC RPC** | https://redmansion.io/srpc |
| **RMC Explorer** | https://redmansion.io |
| **Arbitrum Explorer** | https://sepolia.arbiscan.io |
| **Vault (ARB)** | 0x241bab46ccd186eb71a3550a981462062e8d1938 |
| **USDR (RMC)** | 0x241bAb46ccD186Eb71a3550a981462062E8d1938 |
| **CrowdDeposit** | 0xb346681834359635deee3d181ebf5933916fa27c |
| **RMH** | 0x598cc923b050008b1bdbd6904fb2c974bd249d40 |
| **Investor Vesting** | 0x63cf588a08b9bd44572a394ffc12aa82dd22c5a1 |
| **Team Vesting** | 0x39a2db0ec87fb37a355fc148880ccb25513a8d24 |
| **Mock USDC** | 0x16cc6de309789690c10431d8df6eb725d2effe71 |
| **Bridge Subgraph** | https://api.studio.thegraph.com/query/1718697/rmc-bridge/v1.0.0 |
| **ICO Subgraph** | https://api.studio.thegraph.com/query/1718697/rmc-ico/v1.1.0 |
