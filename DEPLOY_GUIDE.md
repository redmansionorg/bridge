# RMC 项目完整部署指南

本文档详细说明如何从零开始部署整个 RMC 项目到测试网或正式网。

---

## 部署架构概览

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Arbitrum Sepolia (421614)                     │
├─────────────────────────────────────────────────────────────────────┤
│  MockUSDC          - 测试用 USDC                                      │
│  ArbUsdcVault      - Bridge Vault (锁定 USDC)                         │
│  CrowdDeposit      - ICO 众筹合约                                     │
│  RMH               - 治理代币                                         │
│  RMHInvestorVesting - 投资者 Vesting (A轮/B轮)                        │
│  RMHTeamVesting    - 团队 Vesting                                     │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                                  │ Relayer (跨链中继)
                                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                          RMC Chain (192)                             │
├─────────────────────────────────────────────────────────────────────┤
│  USDR              - 稳定币 (1:1 锚定 USDC)                           │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 第一阶段：准备工作

### 1.1 环境检查

```bash
# 确认 Foundry 已安装
~/.foundry/bin/forge --version
~/.foundry/bin/cast --version

# 确认 Node.js 已安装 (Subgraph 需要)
node --version
npm --version

# 确认 Graph CLI 已安装
npx graph --version
```

### 1.2 准备钱包

需要准备以下地址（可以在测试网使用同一个地址简化测试）：

| 角色 | 用途 | 当前测试网地址 |
|------|------|----------------|
| Deployer | 部署合约 | 0xcf6a33b5ba426c3a5f009d15a1ade0abeb0949f6 |
| Admin | 合约管理 | 同 Deployer |
| Treasury | 金库 (60% ICO) | 0xe9c0d932921e479e695e8b6fd93cb4d2872f2261 |
| Liquidity | 流动性 (40% ICO) | 0x8a68a3502a71333949f8c681a7208d20de6725db |
| Relayer | 跨链中继 | 0xfd102f8e2febd8ccc82cbb69e672942e0a97a301 |

### 1.3 准备 .env 文件

```bash
cd /home/ubuntu/workshop/contracts
cp .env.example .env  # 如果有模板的话
```

编辑 `.env` 文件：

```bash
# Deployer 私钥
PRIVATE_KEY=0x...

# RPC URLs
ARBITRUM_SEPOLIA_RPC_URL=https://arb-sepolia.g.alchemy.com/v2/YOUR_KEY
RMC_RPC_URL=https://redmansion.io/srpc

# Admin 地址（部署后自动填充）
ADMIN_ADDRESS=0x...
TREASURY_ADDRESS=0x...
LIQUIDITY_ADDRESS=0x...
RELAYER_ADDRESS=0x...

# API Keys (用于合约验证)
ARBISCAN_API_KEY=...
```

---

## 第二阶段：部署智能合约

### 2.1 部署到 Arbitrum Sepolia

```bash
cd /home/ubuntu/workshop/contracts

# 加载环境变量
source .env

# 部署所有 Arbitrum 合约
~/.foundry/bin/forge script script/DeployTestnet.s.sol:DeployArbitrumTestnet \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL \
  --broadcast \
  --verify \
  -vvv

# 记录输出的合约地址！
```

**部署顺序和依赖关系：**

```
1. MockUSDC (无依赖)
   ↓
2. RMHInvestorVesting (A轮) - 需要预测 RMH 地址
3. RMHInvestorVesting (B轮) - 需要预测 RMH 地址
4. RMHTeamVesting - 需要预测 RMH 地址
   ↓
5. RMH - 需要 Vesting 合约地址
   ↓
6. ArbUsdcVault - 需要 USDC 地址 (仅用于 Bridge)
   ↓
7. CrowdDeposit - 需要 USDC, Liquidity, Treasury 地址
```

**⚠️ 重要：ICO 资金分配逻辑**

CrowdDeposit 合约中资金分配：
- `vault` 参数 → 40% → **Liquidity 钱包** (0x8a68a3502a71333949f8c681a7208d20de6725db)
- `treasury` 参数 → 60% → **Treasury 钱包** (0xe9c0d932921e479e695e8b6fd93cb4d2872f2261)

注意：CrowdDeposit 的 `vault` 不是 ArbUsdcVault，而是 Liquidity 钱包！

**部署后配置：**

```solidity
// 自动执行的配置
vault.addRelayer(relayer);           // Bridge Vault 配置
aRoundVesting.setAllocator(crowdDeposit);
bRoundVesting.setAllocator(crowdDeposit);
crowdDeposit.setInvestorVesting(aRoundVesting);
crowdDeposit.addToWhitelist(deployer);
crowdDeposit.startRound(Round.A);
```

### 2.2 部署到 RMC Chain

```bash
# 使用 Paris EVM (RMC 基于 BSC fork)
cd /home/ubuntu/workshop/contracts

# 部署 USDR
FOUNDRY_PROFILE=rmc ~/.foundry/bin/forge script src-rmc/DeployUSDR.s.sol:DeployUSDR \
  --rpc-url $RMC_RPC_URL \
  --broadcast \
  --legacy \
  -vvv

# 记录 USDR 地址！
```

### 2.3 验证合约

#### Arbitrum Sepolia (Arbiscan)

```bash
# 验证 MockUSDC
~/.foundry/bin/forge verify-contract \
  --chain arbitrum-sepolia \
  --watch \
  $USDC_ADDRESS \
  src/MockUSDC.sol:MockUSDC

# 验证 ArbUsdcVault (需要 constructor args)
~/.foundry/bin/forge verify-contract \
  --chain arbitrum-sepolia \
  --watch \
  --constructor-args $(cast abi-encode "constructor(address,address)" $USDC_ADDRESS $ADMIN_ADDRESS) \
  $VAULT_ADDRESS \
  src/ArbUsdcVault.sol:ArbUsdcVault

# 验证其他合约...
```

#### RMC Chain (https://redmansion.io)

```bash
# 验证 USDR (使用 rmc profile)
FOUNDRY_PROFILE=rmc ~/.foundry/bin/forge verify-contract \
  --chain 192 \
  --watch \
  --constructor-args $(cast abi-encode "constructor(address)" $ADMIN_ADDRESS) \
  --etherscan-api-key rmc \
  --verifier-url https://redmansion.io/api \
  $USDR_ADDRESS \
  src-rmc/USDR.sol:USDR
```

### 2.4 记录部署结果

部署成功后，更新 `contracts/.env`：

```bash
# Contract Addresses (Arbitrum Sepolia)
USDC_ADDRESS=0x...
RMH_ADDRESS=0x...
A_ROUND_VESTING_ADDRESS=0x...
B_ROUND_VESTING_ADDRESS=0x...
TEAM_VESTING_ADDRESS=0x...
VAULT_ADDRESS=0x...
CROWD_DEPOSIT_ADDRESS=0x...

# RMC Chain
USDR_ADDRESS=0x...
```

---

## 第三阶段：部署 Subgraph

### 3.1 更新 Subgraph 配置

**rmc-bridge/subgraph.yaml:**

```bash
cd /home/ubuntu/workshop/subgraphs/rmc-bridge

# 编辑 subgraph.yaml，更新：
# - address: 新的 Vault 地址
# - startBlock: 部署区块号
```

**rmc-ico/subgraph.yaml:**

```bash
cd /home/ubuntu/workshop/subgraphs/rmc-ico

# 编辑 subgraph.yaml，更新所有合约地址：
# - CrowdDeposit address
# - RMH address
# - RMHInvestorVesting address
# - RMHTeamVesting address
# - startBlock: 部署区块号
```

### 3.2 获取部署区块号

```bash
# 从 broadcast 文件获取部署区块号
cat /home/ubuntu/workshop/contracts/broadcast/DeployTestnet.s.sol/421614/run-latest.json | \
  jq '.receipts[0].blockNumber'
```

### 3.3 生成 ABI 文件

```bash
# 从编译输出复制 ABI 到 subgraph
cd /home/ubuntu/workshop/contracts

# Bridge subgraph
cp out/ArbUsdcVault.sol/ArbUsdcVault.json ../subgraphs/rmc-bridge/abis/

# ICO subgraph
cp out/CrowdDeposit.sol/CrowdDeposit.json ../subgraphs/rmc-ico/abis/
cp out/RMH.sol/RMH.json ../subgraphs/rmc-ico/abis/
cp out/RMHInvestorVesting.sol/RMHInvestorVesting.json ../subgraphs/rmc-ico/abis/
cp out/RMHTeamVesting.sol/RMHTeamVesting.json ../subgraphs/rmc-ico/abis/
```

### 3.4 部署 Bridge Subgraph

```bash
cd /home/ubuntu/workshop/subgraphs/rmc-bridge

# 安装依赖
npm install

# 生成代码
npx graph codegen

# 构建
npx graph build

# 认证 (首次需要)
npx graph auth --studio YOUR_DEPLOY_KEY

# 部署
npx graph deploy --studio rmc-bridge

# 记录新的 Subgraph URL！
```

### 3.5 部署 ICO Subgraph

```bash
cd /home/ubuntu/workshop/subgraphs/rmc-ico

npm install
npx graph codegen
npx graph build
npx graph deploy --studio rmc-ico

# 记录新的 Subgraph URL！
```

### 3.6 Subgraph URL 格式

```
https://api.studio.thegraph.com/query/{SUBGRAPH_ID}/{NAME}/{VERSION}
```

---

## 第四阶段：更新应用配置

### 4.1 更新 DApp 配置

**`rmc-dapp/src/lib/constants/contracts.ts`:**

```typescript
export const CONTRACTS = {
  ARB_USDC_VAULT: "0x新地址" as const,
  CROWD_DEPOSIT: "0x新地址" as const,
  RMH: "0x新地址" as const,
  INVESTOR_VESTING: "0x新地址" as const,
  TEAM_VESTING: "0x新地址" as const,
  MOCK_USDC: "0x新地址" as const,
} as const;

export const WALLETS = {
  TREASURY: "0x新地址" as const,
  LIQUIDITY: "0x新地址" as const,
} as const;

export const TOKENS = {
  USDC: {
    address: "0x新地址" as const,
    // ...
  },
  USDR: {
    address: "0x新地址" as const,
    // ...
  },
  RMH: {
    address: "0x新地址" as const,
    // ...
  },
} as const;

export const SUBGRAPH = {
  BRIDGE: "https://api.studio.thegraph.com/query/.../rmc-bridge/v新版本",
  ICO: "https://api.studio.thegraph.com/query/.../rmc-ico/v新版本",
} as const;
```

**`rmc-dapp/src/app/api/protocol-stats/route.ts`:**

```typescript
// 更新合约地址
const USDC_ADDRESS = "0x新地址";
const TREASURY_ADDRESS = "0x新地址";
const LIQUIDITY_ADDRESS = "0x新地址";
const VAULT_ADDRESS = "0x新地址";
const USDR_ADDRESS = "0x新地址";
const CROWD_DEPOSIT_ADDRESS = "0x新地址";
```

### 4.2 更新 Relayer 配置

**`relayer/.env`:**

```bash
# RPC URLs
ARBITRUM_RPC_URL="https://arb-sepolia.g.alchemy.com/v2/YOUR_KEY"
RMC_RPC_URL="https://redmansion.io/srpc"

# Contract Addresses
ARB_USDC_VAULT_ADDRESS="0x新地址"
USDR_ADDRESS="0x新地址"

# Relayer Wallet
RELAYER_PRIVATE_KEY="0x..."

# Subgraph URLs
BRIDGE_SUBGRAPH_URL="https://api.studio.thegraph.com/query/.../rmc-bridge/v新版本"
ICO_SUBGRAPH_URL="https://api.studio.thegraph.com/query/.../rmc-ico/v新版本"
```

### 4.3 重新构建和部署服务

```bash
# 重新构建 DApp
cd /home/ubuntu/workshop/rmc-dapp
sudo docker-compose build
sudo docker-compose up -d

# 重启 Relayer
cd /home/ubuntu/workshop/relayer
sudo docker-compose restart
```

---

## 第五阶段：测试验证

### 5.1 合约功能测试

```bash
cd /home/ubuntu/workshop/contracts
source .env

# 1. 检查 Mock USDC 余额
~/.foundry/bin/cast call $USDC_ADDRESS \
  "balanceOf(address)(uint256)" \
  $DEPLOYER_ADDRESS \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL

# 2. 测试 ICO 投资
~/.foundry/bin/cast send $USDC_ADDRESS \
  "approve(address,uint256)" \
  $CROWD_DEPOSIT_ADDRESS \
  1000000000 \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL

~/.foundry/bin/cast send $CROWD_DEPOSIT_ADDRESS \
  "deposit(uint256)" \
  1000000000 \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL

# 3. 测试 Bridge 存款
~/.foundry/bin/cast send $USDC_ADDRESS \
  "approve(address,uint256)" \
  $VAULT_ADDRESS \
  100000000 \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL

~/.foundry/bin/cast send $VAULT_ADDRESS \
  "deposit(uint256)" \
  100000000 \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL
```

### 5.2 Subgraph 测试

```bash
# 测试 Bridge Subgraph
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"query": "{ bridgeGlobalStats(id: \"global\") { totalDeposits totalLocked } }"}' \
  $BRIDGE_SUBGRAPH_URL

# 测试 ICO Subgraph
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"query": "{ icoGlobalStats(id: \"global\") { totalRaised totalInvestors } }"}' \
  $ICO_SUBGRAPH_URL
```

### 5.3 DApp 测试

1. 访问 DApp 网页
2. 连接钱包
3. 测试 Bridge 功能
4. 测试 ICO 投资
5. 检查 Dashboard 数据显示

### 5.4 Relayer 测试

1. 在 Arbitrum 执行 Bridge 存款
2. 检查 Relayer 日志
3. 验证 RMC Chain 上 USDR 是否铸造成功

---

## 快速部署脚本

创建一键部署脚本 `deploy-all.sh`：

```bash
#!/bin/bash
set -e

echo "=== RMC 项目全量部署 ==="

cd /home/ubuntu/workshop/contracts
source .env

echo ""
echo "=== 第一步：部署 Arbitrum 合约 ==="
~/.foundry/bin/forge script script/DeployTestnet.s.sol:DeployArbitrumTestnet \
  --rpc-url $ARBITRUM_SEPOLIA_RPC_URL \
  --broadcast \
  -vvv

echo ""
echo "=== 第二步：部署 RMC 合约 ==="
FOUNDRY_PROFILE=rmc ~/.foundry/bin/forge script src-rmc/DeployUSDR.s.sol:DeployUSDR \
  --rpc-url $RMC_RPC_URL \
  --broadcast \
  --legacy \
  -vvv

echo ""
echo "=== 部署完成！==="
echo "请记录上面输出的合约地址，并更新以下文件："
echo "1. contracts/.env"
echo "2. rmc-dapp/src/lib/constants/contracts.ts"
echo "3. relayer/.env"
echo "4. subgraphs/rmc-bridge/subgraph.yaml"
echo "5. subgraphs/rmc-ico/subgraph.yaml"
```

---

## 部署检查清单

### 合约部署
- [ ] 准备 Deployer 钱包并充值 ETH (Arbitrum) 和 RMC
- [ ] 配置 `contracts/.env`
- [ ] 部署 Arbitrum 合约
- [ ] 部署 RMC 合约 (USDR)
- [ ] 验证 Arbitrum 合约 (Arbiscan)
- [ ] 验证 RMC 合约 (redmansion.io)
- [ ] 记录所有新合约地址

### Subgraph 部署
- [ ] 更新 `rmc-bridge/subgraph.yaml` 合约地址和起始区块
- [ ] 更新 `rmc-ico/subgraph.yaml` 合约地址和起始区块
- [ ] 复制新的 ABI 文件
- [ ] 部署 rmc-bridge subgraph
- [ ] 部署 rmc-ico subgraph
- [ ] 记录新的 Subgraph URL

### 应用配置
- [ ] 更新 `rmc-dapp/src/lib/constants/contracts.ts`
- [ ] 更新 `rmc-dapp/src/app/api/protocol-stats/route.ts`
- [ ] 更新 `relayer/.env`
- [ ] 重新构建 DApp Docker 镜像
- [ ] 重启 Relayer 服务

### 功能测试
- [ ] 测试 MockUSDC mint 和 transfer
- [ ] 测试 ICO 投资流程
- [ ] 测试 Bridge 存款流程
- [ ] 测试 Relayer 跨链铸造
- [ ] 测试 Bridge 提款流程
- [ ] 验证 Dashboard 数据显示正确

---

## 当前测试网部署 (2024-12-20)

### Arbitrum Sepolia 合约地址

| 合约 | 地址 | 说明 |
|------|------|------|
| MockUSDC | 0x9Ea5828d71Bc6426867bc5046758351a6a16037f | |
| ArbUsdcVault | 0x759d1071de023e631c2f5f48a01bda6d8147d488 | v2: 新增 totalBridgedAmount |
| CrowdDeposit | 0x347218cc6abaebe9b40822625435414aec89630b | v2: vault→liquidity |
| RMH | 0x441d600FEAc35Ea348c49780378D971486Aba12c | |
| RMHInvestorVesting (A轮) | 0x1422Dd5Ba94f1104eae994577eAb60bd60079861 | |
| RMHInvestorVesting (B轮) | 0xCFb1852CB35174b7Aa85Ef0569CD99e7D0833f96 | |
| RMHTeamVesting | 0x27C5202F132CaCd381d95d36e063A9284965112e | |

### RMC Chain 合约地址

| 合约 | 地址 |
|------|------|
| USDR | 0x883a580e1871238f30ff9eaffa4b5715cc1e5743 |

### ⚠️ RMC Chain 重要说明

RMC Chain 是 BSC 兼容链，有以下特殊要求：

| 配置项 | 值 | 说明 |
|--------|-----|------|
| Chain ID | 192 | |
| EVM Version | **paris** | 不支持 cancun (无 PUSH0) |
| Solidity | **0.8.20** | 不能用 0.8.26 |
| RPC URL | https://redmansion.io/srpc | |
| 区块浏览器 | https://redmansion.io | |
| 验证 API | https://redmansion.io/api | Etherscan 兼容 |
| Gas 模式 | Legacy | 不支持 EIP-1559 |

**编译 RMC 合约时必须使用 RMC profile：**
```bash
# 正确方式
FOUNDRY_PROFILE=rmc forge build

# 错误方式 (会使用 cancun EVM)
forge build --contracts src-rmc/USDR.sol
```

**部署到 RMC Chain：**
```bash
# 必须使用 --legacy 参数
cast send --rpc-url "https://redmansion.io/srpc" --legacy ...
```

**验证合约代码：**
```bash
FOUNDRY_PROFILE=rmc forge verify-contract <address> \
  src-rmc/USDR.sol:USDR \
  --chain-id 192 \
  --verifier-url "https://redmansion.io/api" \
  --etherscan-api-key "rmc" \
  --constructor-args $(cast abi-encode "constructor(address)" $ADMIN) \
  --watch
```

### Subgraph URLs

| Subgraph | URL |
|----------|-----|
| rmc-bridge | https://api.studio.thegraph.com/query/1718697/rmc-bridge/v202512200408 |
| rmc-ico | https://api.studio.thegraph.com/query/1718697/rmc-ico/v202512200520 |

### ArbUsdcVault v2 新增功能

**新增状态变量：**
```solidity
uint256 public totalBridgedAmount; // 应该等于 USDR.totalSupply()
```

**新增函数：**
```solidity
// 提取超额 USDC (意外进入 Vault 的资金)
function withdrawExcess(address to) external onlyRole(ADMIN_ROLE);
```

**审计透明度：**
- `Vault.totalBridgedAmount` = 预期铸造的 USDR 数量
- `USDR.totalSupply()` = 实际铸造的 USDR 数量
- 两者应该相等，如果不等说明有异常操作

---

## 正式环境角色配置

### 角色架构概览

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          正式环境角色分离架构                              │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                           │
│  ┌─────────────────┐                                                     │
│  │  Admin (多签)    │ ← Gnosis Safe 3/5 多签                              │
│  │  ADMIN_ROLE      │   - 合约参数修改                                    │
│  │  PAUSER_ROLE     │   - 紧急暂停                                        │
│  └─────────────────┘   - 添加/移除 Relayer                               │
│                                                                           │
│  ┌─────────────────┐                                                     │
│  │  Relayer (热钱包) │ ← 独立的自动化钱包                                  │
│  │  RELAYER_ROLE    │   - 只有跨链操作权限                                │
│  │                  │   - 无 ADMIN 权限 (权限最小化)                      │
│  └─────────────────┘   - 可配置多个 (M/N 多签)                           │
│                                                                           │
│  ┌─────────────────┐                                                     │
│  │  Treasury       │ ← Gnosis Safe 多签                                  │
│  │  (资金钱包)      │   - 接收 ICO 60% 资金                               │
│  └─────────────────┘   - 项目运营资金                                    │
│                                                                           │
│  ┌─────────────────┐                                                     │
│  │  Liquidity      │ ← 可以是 EOA 或多签                                  │
│  │  (流动性钱包)    │   - 接收 ICO 40% 资金                               │
│  └─────────────────┘   - 用于 DEX 流动性                                  │
│                                                                           │
└─────────────────────────────────────────────────────────────────────────┘
```

### 测试网 vs 正式网配置对比

| 角色 | 测试网 (简化) | 正式网 (安全) |
|------|---------------|---------------|
| Admin | Deployer EOA | Gnosis Safe 多签 |
| Relayer | Deployer EOA | 独立热钱包 (无 ADMIN) |
| Treasury | 任意 EOA | Gnosis Safe 多签 |
| Liquidity | 任意 EOA | EOA 或多签 |

### 正式环境部署步骤

#### 1. 准备多签钱包

```bash
# 在 Arbitrum 和 RMC 链上分别创建 Gnosis Safe
# Admin Safe: 3/5 多签
# Treasury Safe: 2/3 多签

# 记录地址
ADMIN_SAFE=0x<Admin多签地址>
TREASURY_SAFE=0x<Treasury多签地址>
LIQUIDITY_WALLET=0x<流动性钱包地址>
RELAYER_HOT_WALLET=0x<Relayer热钱包地址>
```

#### 2. 部署合约时使用多签地址

修改 `DeployTestnet.s.sol` 中的地址常量：

```solidity
contract DeployMainnet is Script {
    // 正式环境地址
    address constant ADMIN_SAFE = 0x<Admin多签地址>;
    address constant TREASURY_WALLET = 0x<Treasury多签地址>;
    address constant LIQUIDITY_WALLET = 0x<流动性钱包地址>;

    function run() public {
        // 使用 ADMIN_SAFE 作为合约管理员
        address admin = ADMIN_SAFE;
        // ...
    }
}
```

#### 3. 配置 Relayer 角色

部署后，通过 Admin 多签执行：

```bash
# 在 USDR 上添加 Relayer
cast send $USDR "addRelayer(address)" $RELAYER_HOT_WALLET \
  --private-key $ADMIN_KEY \
  --rpc-url $RMC_RPC

# 在 Vault 上添加 Relayer
cast send $VAULT "addRelayer(address)" $RELAYER_HOT_WALLET \
  --private-key $ADMIN_KEY \
  --rpc-url $ARB_RPC
```

#### 4. (可选) 配置多签 Relayer

如果需要多个 Relayer 形成 M/N 多签：

```bash
# 添加多个 Relayer
cast send $USDR "addRelayer(address)" $RELAYER_1 --rpc-url $RMC_RPC
cast send $USDR "addRelayer(address)" $RELAYER_2 --rpc-url $RMC_RPC
cast send $USDR "addRelayer(address)" $RELAYER_3 --rpc-url $RMC_RPC

# 设置 2/3 多签要求
cast send $USDR "updateRelayerConfig(uint256,uint256)" 2 3 --rpc-url $RMC_RPC

# Vault 同样配置
cast send $VAULT "addRelayer(address)" $RELAYER_1 --rpc-url $ARB_RPC
cast send $VAULT "addRelayer(address)" $RELAYER_2 --rpc-url $ARB_RPC
cast send $VAULT "addRelayer(address)" $RELAYER_3 --rpc-url $ARB_RPC
cast send $VAULT "updateRelayerConfig(uint256,uint256)" 2 3 --rpc-url $ARB_RPC
```

#### 5. Relayer 节点配置

```bash
# relayer/.env (正式环境)

# 使用独立的 Relayer 热钱包私钥
RELAYER_PRIVATE_KEY="0x<Relayer专用热钱包私钥>"

# 注意事项：
# 1. 此钱包只有 RELAYER_ROLE，无 ADMIN 权限
# 2. 需要在两条链上都有足够 gas
# 3. 私钥应通过安全方式注入 (如 AWS Secrets Manager)
# 4. 不要将私钥提交到代码仓库
```

### 合约角色权限说明

#### ArbUsdcVault (Arbitrum)

| 角色 | 权限 | 说明 |
|------|------|------|
| ADMIN_ROLE | 添加/移除 Relayer, 设置限额, 提取手续费 | 应为多签 |
| RELAYER_ROLE | 执行 withdraw (解锁 USDC) | Relayer 热钱包 |
| PAUSER_ROLE | 暂停/恢复合约 | 应为多签 |

#### USDR (RMC Chain)

| 角色 | 权限 | 说明 |
|------|------|------|
| ADMIN_ROLE | 添加/移除 Relayer, 设置限额 | 应为多签 |
| RELAYER_ROLE | mint (铸造 USDR) | Relayer 热钱包 |
| PAUSER_ROLE | 暂停/恢复合约 | 应为多签 |

#### CrowdDeposit (Arbitrum)

| 角色 | 权限 | 说明 |
|------|------|------|
| ADMIN_ROLE | 管理轮次, 白名单, 设置 Vesting | 应为多签 |
| PAUSER_ROLE | 暂停/恢复合约 | 应为多签 |

### 安全检查清单

- [ ] Admin 地址是多签钱包
- [ ] Relayer 钱包没有 ADMIN_ROLE
- [ ] Treasury 是多签钱包
- [ ] 私钥通过安全方式管理 (不在代码中)
- [ ] Relayer 钱包有足够 gas (两条链)
- [ ] 已测试紧急暂停流程
- [ ] 已测试 Relayer 密钥轮换流程

---

## 权限配置检查清单

### ⚠️ 重要：每次部署后必须验证的权限

在测试过程中发现，权限配置不完整会导致功能失败。以下是必须验证的权限：

#### Arbitrum Sepolia 合约

| 合约 | 权限 | 被授权者 | 验证命令 |
|------|------|----------|----------|
| ArbUsdcVault | RELAYER_ROLE | Relayer 地址 | `cast call $VAULT "hasRole(bytes32,address)(bool)" $(cast keccak "RELAYER_ROLE") $RELAYER` |
| RMHInvestorVesting (A轮) | ALLOCATOR_ROLE | CrowdDeposit | `cast call $A_VESTING "allocator()(address)"` |
| RMHInvestorVesting (B轮) | ALLOCATOR_ROLE | CrowdDeposit | `cast call $B_VESTING "allocator()(address)"` |
| CrowdDeposit | investorVesting | A轮 Vesting | `cast call $CROWD_DEPOSIT "investorVesting()(address)"` |

#### RMC Chain 合约

| 合约 | 权限 | 被授权者 | 验证命令 |
|------|------|----------|----------|
| USDR | RELAYER_ROLE | Relayer 地址 | `cast call $USDR "hasRole(bytes32,address)(bool)" $(cast keccak "RELAYER_ROLE") $RELAYER --rpc-url $RMC_RPC` |

### 手动授权命令 (如果自动部署未执行)

```bash
# 加载环境变量
source /home/ubuntu/workshop/contracts/.env

# Arbitrum Sepolia RPC
ARB_RPC="https://arb-sepolia.g.alchemy.com/v2/3IeBqh_MFLmKNBQDZYgW-"

# 1. 给 CrowdDeposit 授权 ALLOCATOR_ROLE (在 InvestorVesting 上)
~/.foundry/bin/cast send $INVESTOR_VESTING \
  "setAllocator(address)" $CROWD_DEPOSIT \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARB_RPC

# 2. 给 Relayer 授权 RELAYER_ROLE (在 Vault 上)
~/.foundry/bin/cast send $VAULT \
  "addRelayer(address)" $RELAYER_ADDRESS \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARB_RPC

# 3. 给 Relayer 授权 RELAYER_ROLE (在 USDR 上)
~/.foundry/bin/cast send $USDR \
  "addRelayer(address)" $RELAYER_ADDRESS \
  --private-key $PRIVATE_KEY \
  --rpc-url $RMC_RPC \
  --legacy
```

---

## Relayer 重新部署配置

### ⚠️ 重要：合约重新部署后必须重置 Relayer 数据库

当合约被重新部署时，合约的 nonce 会从 0 重新开始。但 Relayer 数据库中可能保留了旧合约的处理记录，导致新的交易被跳过。

### 问题症状

1. Bridge 存款成功，但 USDR 没有铸造
2. Relayer 日志显示 "Already processed" 或静默跳过
3. 数据库中存在与新合约 nonce 冲突的记录

### 解决方案：重置 Relayer 数据库

```bash
cd /home/ubuntu/workshop/relayer

# 1. 连接到数据库
sudo docker exec -it relayer-db-1 psql -U relayer -d rmc_relayer

# 2. 查看当前已处理的 nonce
SELECT * FROM "ProcessedNonce" WHERE chain = 'arbitrum';

# 3. 清除旧的 nonce 记录
DELETE FROM "ProcessedNonce" WHERE chain = 'arbitrum';

# 4. 重置同步状态到新合约的部署区块
-- 获取新合约的部署区块号后更新
UPDATE "SyncState" SET "lastProcessedBlock" = <新部署区块号> WHERE chain = 'arbitrum';

# 5. 退出数据库
\q

# 6. 重启 Relayer 服务
sudo docker-compose restart relayer
```

### 获取新合约部署区块号

```bash
# 从 broadcast 文件获取
cat /home/ubuntu/workshop/contracts/broadcast/DeployTestnet.s.sol/421614/run-latest.json | jq '.receipts[0].blockNumber'

# 或者从 Arbiscan 查询
# https://sepolia.arbiscan.io/address/<合约地址>
```

### 完整的 Relayer 重置脚本

```bash
#!/bin/bash
# reset-relayer.sh

set -e

echo "=== 重置 Relayer 数据库 ==="

# 获取新的部署区块号 (需要先部署合约)
DEPLOY_BLOCK=$(cat /home/ubuntu/workshop/contracts/broadcast/DeployTestnet.s.sol/421614/run-latest.json | jq -r '.receipts[0].blockNumber')
DEPLOY_BLOCK_DEC=$((16#${DEPLOY_BLOCK#0x}))

echo "新合约部署区块: $DEPLOY_BLOCK_DEC"

# 执行数据库重置
sudo docker exec relayer-db-1 psql -U relayer -d rmc_relayer -c "
  DELETE FROM \"ProcessedNonce\" WHERE chain = 'arbitrum';
  DELETE FROM \"ProcessedNonce\" WHERE chain = 'rmc';
  UPDATE \"SyncState\" SET \"lastProcessedBlock\" = $DEPLOY_BLOCK_DEC WHERE chain = 'arbitrum';
"

echo "=== 重启 Relayer ==="
cd /home/ubuntu/workshop/relayer
sudo docker-compose restart relayer

echo "=== 完成 ==="
echo "请等待几秒后检查 Relayer 日志: sudo docker-compose logs -f relayer"
```

---

## 常见问题排查

### 问题 1: ICO 投资失败 - "Vesting allocation failed"

**原因**: CrowdDeposit 合约没有 ALLOCATOR_ROLE 权限调用 InvestorVesting 合约

**解决方案**:
```bash
~/.foundry/bin/cast send $INVESTOR_VESTING \
  "setAllocator(address)" $CROWD_DEPOSIT \
  --private-key $PRIVATE_KEY \
  --rpc-url $ARB_RPC
```

### 问题 2: Bridge 存款成功但 USDR 未铸造

**可能原因**:
1. Relayer 数据库中有旧的 nonce 记录
2. Relayer 没有 RELAYER_ROLE 权限
3. Relayer 监听的是旧合约地址

**解决方案**:
1. 重置 Relayer 数据库 (见上方)
2. 检查 USDR 合约的 Relayer 权限
3. 更新 `relayer/.env` 中的合约地址并重启

### 问题 3: Relayer 健康检查失败

**原因**: Relayer 配置的合约地址与部署的不匹配

**解决方案**:
```bash
# 检查 Relayer 配置
cat /home/ubuntu/workshop/relayer/.env | grep -E "(VAULT|USDR)"

# 确保地址匹配当前部署的合约
# 更新后重启
cd /home/ubuntu/workshop/relayer
sudo docker-compose restart
```

### 问题 4: DApp 显示错误数据

**原因**: DApp 配置的合约地址未更新

**解决方案**:
1. 更新 `rmc-dapp/src/lib/constants/contracts.ts`
2. 更新 `rmc-dapp/src/app/api/protocol-stats/route.ts`
3. 重新构建并重启 DApp

```bash
cd /home/ubuntu/workshop/rmc-dapp
sudo docker-compose build --no-cache
sudo docker-compose up -d
```

---

## 部署后验证脚本

创建验证脚本确保所有配置正确：

```bash
#!/bin/bash
# verify-deployment.sh

source /home/ubuntu/workshop/contracts/.env

ARB_RPC="https://arb-sepolia.g.alchemy.com/v2/3IeBqh_MFLmKNBQDZYgW-"
RMC_RPC="https://redmansion.io/srpc"

echo "=== 部署验证 ==="

echo ""
echo "1. 检查 CrowdDeposit 的 InvestorVesting 配置"
VESTING=$(~/.foundry/bin/cast call $CROWD_DEPOSIT "investorVesting()(address)" --rpc-url $ARB_RPC)
echo "   investorVesting: $VESTING"
if [ "$VESTING" = "$INVESTOR_VESTING" ]; then
  echo "   ✅ 正确"
else
  echo "   ❌ 错误! 期望: $INVESTOR_VESTING"
fi

echo ""
echo "2. 检查 InvestorVesting 的 Allocator 配置"
ALLOCATOR=$(~/.foundry/bin/cast call $INVESTOR_VESTING "allocator()(address)" --rpc-url $ARB_RPC)
echo "   allocator: $ALLOCATOR"
if [ "${ALLOCATOR,,}" = "${CROWD_DEPOSIT,,}" ]; then
  echo "   ✅ 正确"
else
  echo "   ❌ 错误! 期望: $CROWD_DEPOSIT"
fi

echo ""
echo "3. 检查 Vault 的 Relayer 权限"
RELAYER_ROLE=$(~/.foundry/bin/cast keccak "RELAYER_ROLE")
HAS_ROLE=$(~/.foundry/bin/cast call $VAULT "hasRole(bytes32,address)(bool)" $RELAYER_ROLE $RELAYER_ADDRESS --rpc-url $ARB_RPC)
echo "   Relayer has RELAYER_ROLE: $HAS_ROLE"
if [ "$HAS_ROLE" = "true" ]; then
  echo "   ✅ 正确"
else
  echo "   ❌ 错误! 需要添加 Relayer 权限"
fi

echo ""
echo "4. 检查 USDR 的 Relayer 权限 (RMC Chain)"
HAS_ROLE_RMC=$(~/.foundry/bin/cast call $USDR "hasRole(bytes32,address)(bool)" $RELAYER_ROLE $RELAYER_ADDRESS --rpc-url $RMC_RPC)
echo "   Relayer has RELAYER_ROLE: $HAS_ROLE_RMC"
if [ "$HAS_ROLE_RMC" = "true" ]; then
  echo "   ✅ 正确"
else
  echo "   ❌ 错误! 需要添加 Relayer 权限"
fi

echo ""
echo "5. 检查 Relayer 服务状态"
cd /home/ubuntu/workshop/relayer
HEALTH=$(curl -s http://localhost:3031/health | jq -r '.status')
echo "   Relayer status: $HEALTH"
if [ "$HEALTH" = "healthy" ]; then
  echo "   ✅ 正确"
else
  echo "   ❌ 错误! Relayer 不健康"
fi

echo ""
echo "=== 验证完成 ==="
```

---

## 注意事项

1. **RMC Chain 特殊性**：使用 Paris EVM (无 PUSH0)，需要 `--legacy` 标志
2. **Subgraph 同步时间**：新部署的 Subgraph 需要时间同步，请等待几分钟
3. **合约验证**：确保使用完全相同的编译器设置
4. **私钥安全**：正式环境切勿在代码中暴露私钥，使用 AWS Secrets Manager 或类似服务
5. **Gas 费用**：确保各钱包有足够 Gas
6. **角色分离**：正式环境务必分离 Admin 和 Relayer 角色，遵循最小权限原则
7. **Relayer 数据库**：每次重新部署合约后，必须重置 Relayer 数据库中的 ProcessedNonce 记录
8. **权限验证**：部署后务必运行验证脚本，确保所有权限配置正确
