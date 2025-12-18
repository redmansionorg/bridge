# 地址配置指南 (Address Configuration Guide)

本文档详细说明 `.env` 文件中各个地址参数的含义和配置方法。

## 目录

- [概述](#概述)
- [ADMIN_ADDRESS](#admin_address)
- [TREASURY_ADDRESS](#treasury_address)
- [RELAYER_ADDRESS](#relayer_address)
- [多 Relayer 多签机制](#多-relayer-多签机制)
- [测试网 vs 主网配置](#测试网-vs-主网配置)

---

## 概述

```env
# ====================
# Admin Addresses
# ====================
ADMIN_ADDRESS=
TREASURY_ADDRESS=
RELAYER_ADDRESS=
```

| 参数 | 类型 | 角色 | 权限 |
|------|------|------|------|
| **ADMIN_ADDRESS** | 钱包地址 | 管理员 | 合约参数配置、暂停/恢复、紧急操作 |
| **TREASURY_ADDRESS** | 钱包地址 | 财务库 | 接收 ICO 资金、持有 RMH |
| **RELAYER_ADDRESS** | 钱包地址 | 中继器 | 跨链 mint/burn 签名 |

> **重要**: 这三个都是**钱包地址**，不是我们部署的合约地址。

---

## ADMIN_ADDRESS

### 功能权限

- 设置 mint 限额、费用率
- 暂停/恢复合约 (紧急情况)
- 添加/移除 Relayer
- 更新多签配置 (1/1 → 2/3)
- 添加团队 Vesting 受益人
- 管理 ICO 白名单
- 启动/结束融资轮次

### 配置建议

| 阶段 | 建议 |
|------|------|
| 测试网 | 部署者的个人钱包地址 |
| 主网 | Safe 多签钱包 (如 2/3 或 3/5) |

### 示例

```env
# 测试网 - 个人钱包
ADMIN_ADDRESS=0x1234567890abcdef1234567890abcdef12345678

# 主网 - Safe 多签
ADMIN_ADDRESS=0xSafeMultisigAddress...
```

---

## TREASURY_ADDRESS

### 功能

- 接收 CrowdDeposit 的 **60% USDC** (ICO 资金)
- 持有 **30M RMH** (社区 10% + 运营 10% + 储备 10%)
- 后续资金分配、生态激励发放

### 资金流向

```
用户参与 ICO
     ↓
CrowdDeposit 合约
     ↓
  ┌──────────────────┐
  │  40% → Vault     │  (跨链流动性，锁在合约中)
  │  60% → Treasury  │  (运营资金，转到财务库)
  └──────────────────┘
           ↓
     Safe 多签钱包
     (团队控制)
```

### 什么是 Safe 多签钱包？

推荐使用 [Safe{Wallet}](https://app.safe.global/)（原 Gnosis Safe）：

1. 在 Safe 官网创建多签钱包
2. 设置签名者 (如 3 个创始人的地址)
3. 设置阈值 (如 2/3，需要 2 人签名才能执行)
4. 得到一个合约地址 → 这就是 TREASURY_ADDRESS

> Safe 本身是一个合约，但它是**通用的多签钱包合约**，不是我们项目特定的合约。

### 配置建议

| 阶段 | 建议 |
|------|------|
| 测试网 | 部署者的个人钱包地址 |
| 主网 | Safe 多签钱包地址 |

---

## RELAYER_ADDRESS

### 功能

- 在 RMC 链的 USDR 合约上执行 mint
- 在 Arbitrum 的 Vault 合约上标记存款已处理
- 签名授权提款/退款操作

### 工作原理

Relayer 是一个**后端服务**（Node.js 程序），它：

1. 监听 Arbitrum 上的 USDC 存款事件
2. 用自己的私钥签名
3. 调用 RMC 链上的 USDR.mint()

```
Relayer 服务 (Node.js)
      │
      │ 持有私钥
      ↓
Relayer 钱包 (0xAAA...)
      │
      │ 调用合约
      ↓
USDR.mint() / Vault.withdraw()
```

### 配置建议

| 阶段 | 数量 | 说明 |
|------|------|------|
| MVP | 1 个 | 单个 Relayer 服务 |
| 生产 | 2-3 个 | 多个独立服务，实现去中心化 |

---

## 多 Relayer 多签机制

### 为什么需要多签？

单个 Relayer 的风险：
- 私钥泄露 → 资金被盗
- 服务故障 → 跨链停摆
- 作恶可能 → 无法制约

多签解决方案：M/N 签名要求

### 工作流程

```
配置：3 个 Relayer 地址，要求 2/3 签名

Relayer 1 钱包: 0xAAA...  (服务器 A)
Relayer 2 钱包: 0xBBB...  (服务器 B)
Relayer 3 钱包: 0xCCC...  (服务器 C)

Mint 流程：
┌─────────────────────────────────────────────────┐
│ 1. 用户在 Arbitrum 存入 USDC                      │
│                                                 │
│ 2. 三个 Relayer 服务都监听到这笔交易               │
│    - Relayer 1: 检测到存款，用私钥签名             │
│    - Relayer 2: 检测到存款，用私钥签名             │
│    - Relayer 3: 检测到存款，用私钥签名             │
│                                                 │
│ 3. 签名汇总 (通过 P2P 或共享数据库)                │
│                                                 │
│ 4. 任意一方调用 mintWithSignatures()             │
│    传入: [signature1, signature2]               │
│                                                 │
│ 5. 合约验证：                                    │
│    - 检查签名数量 >= 2                           │
│    - 验证每个签名者都有 RELAYER_ROLE             │
│    - 验证无重复签名                              │
│    - 通过 → 执行 mint                           │
└─────────────────────────────────────────────────┘
```

### 合约层面

```solidity
// 单签模式 (1/1) - MVP 阶段
// 直接调用，只需 RELAYER_ROLE 权限
function mint(address to, uint256 amount) external onlyRole(RELAYER_ROLE)

// 多签模式 (M/N) - 生产阶段
// 需要收集多个签名后调用
function mintWithSignatures(
    address to,
    uint256 amount,
    bytes32 sourceChain,
    bytes32 sourceTxHash,
    uint256 sourceNonce,
    bytes[] calldata signatures  // 多个 Relayer 的签名数组
) external
```

### 配置流程

**MVP 阶段 (1/1 单签):**

```
.env 文件:
RELAYER_ADDRESS=0xAAA

部署后合约状态:
├── requiredSignatures = 1
├── totalRelayers = 1
└── Relayers: [0xAAA]

调用方式:
usdr.mint(user, amount)  // 直接调用
```

**升级到生产 (2/3 多签):**

```bash
# Admin 执行以下操作:

# 1. 添加更多 Relayer
usdr.addRelayer(0xBBB)
usdr.addRelayer(0xCCC)

# 2. 更新多签配置
usdr.updateRelayerConfig(2, 3)  // 2/3 签名要求
```

```
升级后合约状态:
├── requiredSignatures = 2
├── totalRelayers = 3
└── Relayers: [0xAAA, 0xBBB, 0xCCC]

调用方式:
usdr.mintWithSignatures(user, amount, ..., [sig1, sig2])
```

### 简单理解

| 项目 | 数量 | 说明 |
|------|------|------|
| Relayer 服务 | 1-3 个 | 独立运行的 Node.js 程序 |
| Relayer 钱包 | 1-3 个 | 每个服务有自己的私钥 |
| 合约调用者 | 1 个 | 汇总签名后，只需一个发起交易 |

---

## 测试网 vs 主网配置

### 测试网配置 (简化)

所有地址可以用同一个钱包，方便测试：

```env
# 测试网 - 全部用部署者地址
ADMIN_ADDRESS=0x你的测试钱包地址
TREASURY_ADDRESS=0x你的测试钱包地址
RELAYER_ADDRESS=0x你的测试钱包地址
```

### 主网配置 (安全)

```env
# 主网 - 分离职责
ADMIN_ADDRESS=0xSafe多签地址_管理员组
TREASURY_ADDRESS=0xSafe多签地址_财务组
RELAYER_ADDRESS=0xRelayer服务热钱包
```

### 配置对比

| 参数 | 测试网 | 主网 |
|------|--------|------|
| ADMIN | 个人钱包 | Safe 多签 (2/3 或 3/5) |
| TREASURY | 个人钱包 | Safe 多签 |
| RELAYER | 个人钱包 | 专用热钱包 (后续可加多个) |

---

## 相关文档

- [RMC-MultiSig-Relayer-Design.md](../../docs/RMC-MultiSig-Relayer-Design.md) - 多签 Relayer 详细设计
- [RMC-Confirmed-Decisions.md](../../docs/RMC-Confirmed-Decisions.md) - 已确认的设计决策
- [.env.example](../.env.example) - 环境变量模板
