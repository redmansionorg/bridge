# RMC Subgraph 索引方案

## 1. 托管服务选择

### 当前选择: The Graph Studio

由于 Alchemy Subgraphs 暂停注册，MVP 阶段使用 **The Graph Studio**。

- 官网: https://thegraph.com/studio
- 支持链: Arbitrum One ✅
- 免费额度: 100,000 查询/月
- 付费: 按查询量，使用 GRT 代币

### 后续迁移计划

| 阶段 | 托管服务 | 说明 |
|------|----------|------|
| MVP | The Graph Studio | 免费额度足够测试 |
| 正式上线 | The Graph Network (去中心化) | 更稳定，按量付费 |
| 备选 | Alchemy Subgraphs | 等开放注册后可迁移 |

---

## 2. Subgraph 拆分策略

建议创建 **2 个独立的 Subgraph**，便于维护和独立部署：

```
┌─────────────────────────────────────────────────────────────────────┐
│                      Subgraph 拆分                                   │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│   Subgraph 1: rmc-bridge                                           │
│   ├── 链: Arbitrum One                                             │
│   ├── 合约: ArbUsdcVault                                           │
│   └── 用途: 跨链桥相关数据索引                                       │
│                                                                     │
│   Subgraph 2: rmc-ico                                              │
│   ├── 链: Arbitrum One                                             │
│   ├── 合约: CrowdDeposit, RMH, InvestorVesting, TeamVesting        │
│   └── 用途: ICO 和代币相关数据索引                                   │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 3. Subgraph 1: rmc-bridge

### 3.1 监听的合约

| 合约 | 地址 | 说明 |
|------|------|------|
| ArbUsdcVault | (部署后填写) | USDC 锁仓合约 |

### 3.2 监听的事件

```solidity
// ArbUsdcVault.sol 中需要定义的事件
event Deposited(
    address indexed user,
    uint256 amount,
    uint256 indexed nonce,
    uint256 timestamp
);

event Withdrawn(
    address indexed user,
    uint256 amount,
    uint256 indexed nonce,
    uint256 timestamp
);

event DepositProcessed(
    uint256 indexed nonce,
    bytes32 rmcTxHash
);
```

### 3.3 Schema 定义

```graphql
# schema.graphql for rmc-bridge

"""
单笔跨链存款记录 (Arbitrum → RMC)
"""
type Deposit @entity {
  "唯一ID: txHash-logIndex"
  id: ID!

  "存款用户地址"
  user: Bytes!

  "存款金额 (USDC, 6 decimals)"
  amount: BigInt!

  "唯一序号，用于防重放"
  nonce: BigInt!

  "Arbitrum 区块时间戳"
  timestamp: BigInt!

  "Arbitrum 区块号"
  blockNumber: BigInt!

  "Arbitrum 交易哈希"
  txHash: Bytes!

  "处理状态: PENDING, PROCESSING, COMPLETED"
  status: DepositStatus!

  "RMC 链上的 mint 交易哈希 (处理完成后填写)"
  rmcTxHash: Bytes

  "处理完成时间"
  processedAt: BigInt
}

enum DepositStatus {
  PENDING
  PROCESSING
  COMPLETED
}

"""
单笔跨链提款记录 (RMC → Arbitrum)
"""
type Withdrawal @entity {
  "唯一ID: txHash-logIndex"
  id: ID!

  "提款用户地址"
  user: Bytes!

  "提款金额 (USDC, 6 decimals)"
  amount: BigInt!

  "唯一序号"
  nonce: BigInt!

  "区块时间戳"
  timestamp: BigInt!

  "区块号"
  blockNumber: BigInt!

  "交易哈希"
  txHash: Bytes!
}

"""
用户跨链统计
"""
type UserBridgeStats @entity {
  "用户地址"
  id: ID!

  "总存款次数"
  totalDeposits: Int!

  "总存款金额"
  totalDepositAmount: BigInt!

  "总提款次数"
  totalWithdrawals: Int!

  "总提款金额"
  totalWithdrawalAmount: BigInt!

  "首次使用时间"
  firstUsedAt: BigInt!

  "最后使用时间"
  lastUsedAt: BigInt!
}

"""
全局跨链桥统计
"""
type BridgeGlobalStats @entity {
  "固定ID: 'global'"
  id: ID!

  "总存款次数"
  totalDeposits: Int!

  "总存款金额 (USDC)"
  totalDepositAmount: BigInt!

  "总提款次数"
  totalWithdrawals: Int!

  "总提款金额 (USDC)"
  totalWithdrawalAmount: BigInt!

  "独立用户数"
  uniqueUsers: Int!

  "待处理存款数量"
  pendingDeposits: Int!
}
```

### 3.4 Mapping 逻辑

```typescript
// src/mapping.ts for rmc-bridge

import { Deposited, Withdrawn, DepositProcessed } from "../generated/ArbUsdcVault/ArbUsdcVault"
import { Deposit, Withdrawal, UserBridgeStats, BridgeGlobalStats } from "../generated/schema"
import { BigInt } from "@graphprotocol/graph-ts"

export function handleDeposited(event: Deposited): void {
  // 创建 Deposit 实体
  let id = event.transaction.hash.toHexString() + "-" + event.logIndex.toString()
  let deposit = new Deposit(id)

  deposit.user = event.params.user
  deposit.amount = event.params.amount
  deposit.nonce = event.params.nonce
  deposit.timestamp = event.params.timestamp
  deposit.blockNumber = event.block.number
  deposit.txHash = event.transaction.hash
  deposit.status = "PENDING"
  deposit.save()

  // 更新用户统计
  let userStats = UserBridgeStats.load(event.params.user.toHexString())
  if (userStats == null) {
    userStats = new UserBridgeStats(event.params.user.toHexString())
    userStats.totalDeposits = 0
    userStats.totalDepositAmount = BigInt.fromI32(0)
    userStats.totalWithdrawals = 0
    userStats.totalWithdrawalAmount = BigInt.fromI32(0)
    userStats.firstUsedAt = event.params.timestamp
  }
  userStats.totalDeposits += 1
  userStats.totalDepositAmount = userStats.totalDepositAmount.plus(event.params.amount)
  userStats.lastUsedAt = event.params.timestamp
  userStats.save()

  // 更新全局统计
  let globalStats = BridgeGlobalStats.load("global")
  if (globalStats == null) {
    globalStats = new BridgeGlobalStats("global")
    globalStats.totalDeposits = 0
    globalStats.totalDepositAmount = BigInt.fromI32(0)
    globalStats.totalWithdrawals = 0
    globalStats.totalWithdrawalAmount = BigInt.fromI32(0)
    globalStats.uniqueUsers = 0
    globalStats.pendingDeposits = 0
  }
  globalStats.totalDeposits += 1
  globalStats.totalDepositAmount = globalStats.totalDepositAmount.plus(event.params.amount)
  globalStats.pendingDeposits += 1
  globalStats.save()
}

export function handleWithdrawn(event: Withdrawn): void {
  // 类似逻辑...
}

export function handleDepositProcessed(event: DepositProcessed): void {
  // 更新 Deposit 状态为 COMPLETED
  // 更新 pendingDeposits 计数
}
```

### 3.5 常用查询示例

```graphql
# 查询用户的跨链历史
query UserDeposits($user: Bytes!, $first: Int!, $skip: Int!) {
  deposits(
    where: { user: $user }
    orderBy: timestamp
    orderDirection: desc
    first: $first
    skip: $skip
  ) {
    id
    amount
    nonce
    timestamp
    txHash
    status
    rmcTxHash
  }
}

# 查询待处理的存款
query PendingDeposits {
  deposits(
    where: { status: PENDING }
    orderBy: timestamp
    orderDirection: asc
  ) {
    id
    user
    amount
    nonce
    timestamp
    txHash
  }
}

# 查询全局统计
query GlobalStats {
  bridgeGlobalStats(id: "global") {
    totalDeposits
    totalDepositAmount
    totalWithdrawals
    totalWithdrawalAmount
    uniqueUsers
    pendingDeposits
  }
}

# 查询用户统计
query UserStats($user: ID!) {
  userBridgeStats(id: $user) {
    totalDeposits
    totalDepositAmount
    totalWithdrawals
    totalWithdrawalAmount
    firstUsedAt
    lastUsedAt
  }
}
```

---

## 4. Subgraph 2: rmc-ico

### 4.1 监听的合约

| 合约 | 地址 | 说明 |
|------|------|------|
| CrowdDeposit | (部署后填写) | ICO 融资合约 |
| RMH | (部署后填写) | 权益代币合约 |
| RMHInvestorVesting | (部署后填写) | 投资人释放合约 |
| RMHTeamVesting | (部署后填写) | 团队释放合约 |

### 4.2 监听的事件

```solidity
// CrowdDeposit.sol
event Invested(
    address indexed investor,
    uint256 usdcAmount,
    uint256 rmhAmount,
    uint8 indexed round,
    uint256 timestamp
);

event RoundStarted(uint8 indexed round, uint256 timestamp);
event RoundEnded(uint8 indexed round, uint256 timestamp);
event RoundSettled(uint8 indexed round, uint256 totalRaised, uint256 timestamp);

// RMH.sol (标准 ERC20 事件)
event Transfer(address indexed from, address indexed to, uint256 value);
event DelegateChanged(address indexed delegator, address indexed fromDelegate, address indexed toDelegate);
event DelegateVotesChanged(address indexed delegate, uint256 previousBalance, uint256 newBalance);

// Vesting 合约
event TokensClaimed(address indexed beneficiary, uint256 amount, uint256 timestamp);
event BeneficiaryAdded(address indexed beneficiary, uint256 amount, string category);
```

### 4.3 Schema 定义

```graphql
# schema.graphql for rmc-ico

# ==================== ICO 相关 ====================

"""
投资记录
"""
type Investment @entity {
  "唯一ID: txHash-logIndex"
  id: ID!

  "投资人地址"
  investor: Bytes!

  "投资金额 (USDC, 6 decimals)"
  usdcAmount: BigInt!

  "获得的 RMH 数量 (18 decimals)"
  rmhAmount: BigInt!

  "投资轮次: 1=A轮, 2=B轮"
  round: Int!

  "时间戳"
  timestamp: BigInt!

  "区块号"
  blockNumber: BigInt!

  "交易哈希"
  txHash: Bytes!
}

"""
投资人信息
"""
type Investor @entity {
  "投资人地址"
  id: ID!

  "A轮投资额 (USDC)"
  roundAAmount: BigInt!

  "B轮投资额 (USDC)"
  roundBAmount: BigInt!

  "总投资额 (USDC)"
  totalAmount: BigInt!

  "获得的 RMH 总量"
  totalRMH: BigInt!

  "已领取的 RMH"
  claimedRMH: BigInt!

  "首次投资时间"
  firstInvestAt: BigInt!

  "最后投资时间"
  lastInvestAt: BigInt!

  "投资记录"
  investments: [Investment!]! @derivedFrom(field: "investor")
}

"""
融资轮次状态
"""
type Round @entity {
  "轮次ID: 'roundA' 或 'roundB'"
  id: ID!

  "轮次编号: 1 或 2"
  number: Int!

  "目标金额 (USDC)"
  target: BigInt!

  "已募集金额 (USDC)"
  raised: BigInt!

  "投资人数量"
  investorCount: Int!

  "RMH 单价 (1 USDC = ? RMH)"
  rate: BigInt!

  "状态: INACTIVE, ACTIVE, ENDED, SETTLED"
  status: RoundStatus!

  "开始时间"
  startedAt: BigInt

  "结束时间"
  endedAt: BigInt

  "结算时间"
  settledAt: BigInt
}

enum RoundStatus {
  INACTIVE
  ACTIVE
  ENDED
  SETTLED
}

"""
ICO 全局统计
"""
type ICOGlobalStats @entity {
  "固定ID: 'global'"
  id: ID!

  "总募集金额"
  totalRaised: BigInt!

  "总投资人数"
  totalInvestors: Int!

  "总分配 RMH"
  totalRMHAllocated: BigInt!

  "当前轮次"
  currentRound: Int!
}

# ==================== RMH 代币相关 ====================

"""
RMH 持有人
"""
type RMHHolder @entity {
  "持有人地址"
  id: ID!

  "当前余额"
  balance: BigInt!

  "锁仓中的余额 (Vesting)"
  lockedBalance: BigInt!

  "已领取的 Vesting 数量"
  claimedAmount: BigInt!

  "投票权重"
  votingPower: BigInt!

  "委托给谁"
  delegateTo: Bytes

  "首次持有时间"
  firstHeldAt: BigInt!

  "最后更新时间"
  lastUpdatedAt: BigInt!
}

"""
RMH 转账记录
"""
type RMHTransfer @entity {
  "唯一ID: txHash-logIndex"
  id: ID!

  "发送方"
  from: Bytes!

  "接收方"
  to: Bytes!

  "金额"
  amount: BigInt!

  "时间戳"
  timestamp: BigInt!

  "交易哈希"
  txHash: Bytes!
}

"""
RMH 全局统计
"""
type RMHGlobalStats @entity {
  "固定ID: 'global'"
  id: ID!

  "总供应量"
  totalSupply: BigInt!

  "流通量 (总供应 - 锁仓)"
  circulatingSupply: BigInt!

  "锁仓总量"
  totalLocked: BigInt!

  "持有人数量"
  holderCount: Int!

  "总转账次数"
  transferCount: Int!
}

# ==================== Vesting 相关 ====================

"""
Vesting 领取记录
"""
type VestingClaim @entity {
  "唯一ID: txHash-logIndex"
  id: ID!

  "受益人地址"
  beneficiary: Bytes!

  "领取金额"
  amount: BigInt!

  "Vesting 类型: INVESTOR, DEVELOPER, CREATOR, COMMUNITY, OPERATION, RESERVE"
  vestingType: VestingType!

  "时间戳"
  timestamp: BigInt!

  "交易哈希"
  txHash: Bytes!
}

enum VestingType {
  INVESTOR
  DEVELOPER
  CREATOR
  COMMUNITY
  OPERATION
  RESERVE
}

"""
Vesting 受益人
"""
type VestingBeneficiary @entity {
  "唯一ID: address-vestingType"
  id: ID!

  "受益人地址"
  beneficiary: Bytes!

  "Vesting 类型"
  vestingType: VestingType!

  "总分配额度"
  totalAmount: BigInt!

  "已领取金额"
  claimedAmount: BigInt!

  "剩余可领取"
  remainingAmount: BigInt!

  "添加时间"
  addedAt: BigInt!
}

"""
Vesting 统计 (按类型)
"""
type VestingStats @entity {
  "Vesting 类型"
  id: ID!

  "总分配额度"
  totalAmount: BigInt!

  "已释放金额"
  releasedAmount: BigInt!

  "受益人数量"
  beneficiaryCount: Int!
}
```

### 4.4 常用查询示例

```graphql
# 查询投资人信息
query InvestorInfo($investor: ID!) {
  investor(id: $investor) {
    roundAAmount
    roundBAmount
    totalAmount
    totalRMH
    claimedRMH
    investments(orderBy: timestamp, orderDirection: desc) {
      usdcAmount
      rmhAmount
      round
      timestamp
      txHash
    }
  }
}

# 查询融资轮次状态
query RoundStatus {
  rounds(orderBy: number) {
    id
    number
    target
    raised
    investorCount
    rate
    status
    startedAt
    endedAt
  }
}

# 查询最近的投资记录
query RecentInvestments($first: Int!, $skip: Int!) {
  investments(
    orderBy: timestamp
    orderDirection: desc
    first: $first
    skip: $skip
  ) {
    investor
    usdcAmount
    rmhAmount
    round
    timestamp
    txHash
  }
}

# 查询 RMH 持有排行榜
query RMHLeaderboard($first: Int!) {
  rmhholders(
    orderBy: balance
    orderDirection: desc
    first: $first
    where: { balance_gt: "0" }
  ) {
    id
    balance
    votingPower
    lockedBalance
  }
}

# 查询 RMH 全局统计
query RMHStats {
  rmhglobalStats(id: "global") {
    totalSupply
    circulatingSupply
    totalLocked
    holderCount
  }
}

# 查询用户的 Vesting 状态
query UserVesting($beneficiary: Bytes!) {
  vestingBeneficiaries(where: { beneficiary: $beneficiary }) {
    vestingType
    totalAmount
    claimedAmount
    remainingAmount
  }
  vestingClaims(
    where: { beneficiary: $beneficiary }
    orderBy: timestamp
    orderDirection: desc
  ) {
    amount
    vestingType
    timestamp
    txHash
  }
}

# 查询 Vesting 释放统计
query VestingOverview {
  vestingStats_collection: vestingStats {
    id
    totalAmount
    releasedAmount
    beneficiaryCount
  }
}
```

---

## 5. 项目结构

```
subgraphs/
├── rmc-bridge/
│   ├── subgraph.yaml           # 配置文件
│   ├── schema.graphql          # 数据模型
│   ├── src/
│   │   └── mapping.ts          # 事件处理逻辑
│   ├── abis/
│   │   └── ArbUsdcVault.json   # 合约 ABI
│   └── package.json
│
└── rmc-ico/
    ├── subgraph.yaml
    ├── schema.graphql
    ├── src/
    │   ├── crowd-deposit.ts
    │   ├── rmh.ts
    │   └── vesting.ts
    ├── abis/
    │   ├── CrowdDeposit.json
    │   ├── RMH.json
    │   ├── RMHInvestorVesting.json
    │   └── RMHTeamVesting.json
    └── package.json
```

---

## 6. subgraph.yaml 配置示例

### rmc-bridge/subgraph.yaml

```yaml
specVersion: 0.0.5
schema:
  file: ./schema.graphql
dataSources:
  - kind: ethereum
    name: ArbUsdcVault
    network: arbitrum-one
    source:
      address: "0x..." # 部署后填写
      abi: ArbUsdcVault
      startBlock: 0 # 部署区块号
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.7
      language: wasm/assemblyscript
      entities:
        - Deposit
        - Withdrawal
        - UserBridgeStats
        - BridgeGlobalStats
      abis:
        - name: ArbUsdcVault
          file: ./abis/ArbUsdcVault.json
      eventHandlers:
        - event: Deposited(indexed address,uint256,indexed uint256,uint256)
          handler: handleDeposited
        - event: Withdrawn(indexed address,uint256,indexed uint256,uint256)
          handler: handleWithdrawn
        - event: DepositProcessed(indexed uint256,bytes32)
          handler: handleDepositProcessed
      file: ./src/mapping.ts
```

---

## 7. 部署步骤

### 7.1 在 The Graph Studio 创建 Subgraph

1. 访问 https://thegraph.com/studio
2. 连接钱包
3. 点击 "Create a Subgraph"
4. 创建两个 Subgraph:
   - `rmc-bridge`
   - `rmc-ico`
5. 选择 Network: `Arbitrum One`

### 7.2 本地开发与部署

```bash
# 安装 Graph CLI
npm install -g @graphprotocol/graph-cli

# 进入 subgraph 目录
cd subgraphs/rmc-bridge

# 安装依赖
npm install

# 生成代码
graph codegen

# 构建
graph build

# 认证 (从 Studio 获取 deploy key)
graph auth --studio <DEPLOY_KEY>

# 部署
graph deploy --studio rmc-bridge
```

### 7.3 测试查询

部署后，在 Studio 的 Playground 中测试查询。

---

## 8. 注意事项

### 8.1 合约事件设计要求

为了让 Subgraph 能正确索引，合约事件需要：

1. **使用 indexed 关键字**: 方便过滤查询
2. **包含时间戳**: 便于排序和时间范围查询
3. **包含唯一标识**: 如 nonce，便于去重

### 8.2 数据一致性

- Subgraph 有轻微延迟（几秒到几十秒）
- 实时数据（如余额）建议直接 RPC 查询
- 历史数据和统计数据使用 Subgraph

### 8.3 费用预估

| 月查询量 | The Graph Studio 费用 |
|----------|----------------------|
| < 100,000 | 免费 |
| 100,000 - 1,000,000 | ~$4-40 (GRT) |
| > 1,000,000 | 按量计费 |

MVP 阶段免费额度足够使用。
