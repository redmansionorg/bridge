# RMC 跨链桥 + ICO 融资方案

## 1. 项目概述

本项目旨在建立一个从 Arbitrum 到 RMC 链的稳定币跨链桥，同时支持通过 ICO 募集资金以建立 RMC 生态的基础流动性和运营资金。

### 1.1 核心目标

- 建立 USDC (Arbitrum) → USDR (RMC) 的跨链通道
- 通过 A/B 轮融资募集生态启动资金
- 发行 RMH 权益代币，赋予投资人治理权和未来收益权

### 1.2 涉及的区块链

| 链 | 类型 | 用途 |
|---|------|------|
| Arbitrum | Layer 2 (主流链) | USDC 锁仓、ICO 融资、RMH 发行 |
| RMC | POA 链 (Fork BSC) | USDR 流通、生态应用 |

---

## 2. 系统架构

### 2.1 整体架构图

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                Arbitrum Chain                                    │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│   ┌─────────────┐      ┌──────────────────┐      ┌─────────────────────────┐   │
│   │   投资人    │      │  CrowdDeposit    │      │      Safe 多签          │   │
│   │             │─USDC─▶│    (融资合约)    │─60%─▶│     (Treasury)         │   │
│   └─────────────┘      │                  │      └─────────────────────────┘   │
│                        │  ┌────────────┐  │                                     │
│                        │  │ 状态管理   │  │                                     │
│                        │  │ - A轮进行中│  │      ┌─────────────────────────┐   │
│                        │  │ - A轮结算  │  │      │       RMH.sol           │   │
│                        │  │ - B轮进行中│  │      │    (权益代币+投票)       │   │
│                        │  │ - B轮结算  │  │      └───────────┬─────────────┘   │
│                        │  │ - 已完成   │  │                  │                 │
│                        │  └────────────┘  │                  ▼                 │
│                        └────────┬─────────┘      ┌─────────────────────────┐   │
│                                 │                │   Vesting Contracts      │   │
│                                40%               │  ┌───────────────────┐  │   │
│                                 │                │  │ InvestorVesting   │  │   │
│                                 ▼                │  │ (B轮后1年释放)     │  │   │
│                        ┌──────────────────┐     │  ├───────────────────┤  │   │
│                        │  ArbUsdcVault    │     │  │ TeamVesting       │  │   │
│                        │   (USDC锁仓)     │     │  │ (Cliff6月+5年)    │  │   │
│                        └────────┬─────────┘     │  └───────────────────┘  │   │
│                                 │                └─────────────────────────┘   │
│   ┌─────────────┐               │                                              │
│   │  普通用户   │─USDC─────────▶│                                              │
│   │  (跨链)    │               │                                              │
│   └─────────────┘               │                                              │
│                                 │                                              │
└─────────────────────────────────│──────────────────────────────────────────────┘
                                  │
                                  │ Off-chain Relayer
                                  │ (监听事件 → 执行跨链)
                                  │
┌─────────────────────────────────│──────────────────────────────────────────────┐
│                                 ▼                          RMC Chain            │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                 │
│                        ┌──────────────────┐                                     │
│                        │    USDR.sol      │                                     │
│                        │   (稳定币)       │                                     │
│                        │                  │                                     │
│                        │  mint() ◀── Relayer                                   │
│                        │  burn() ──▶ 提款                                      │
│                        └──────────────────┘                                     │
│                                                                                 │
│                        (未来) RMC 主币释放合约                                    │
│                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 合约清单

#### Arbitrum 链

| 合约 | 功能 | 基于 |
|------|------|------|
| `ArbUsdcVault.sol` | USDC 锁仓，跨链桥 Arbitrum 侧 | OpenZeppelin |
| `CrowdDeposit.sol` | A/B 轮融资入口 | 自定义 |
| `RMH.sol` | 权益代币 (ERC20 + 投票) | OpenZeppelin ERC20Votes |
| `RMHInvestorVesting.sol` | 投资人 RMH 释放 | OpenZeppelin VestingWallet |
| `RMHTeamVesting.sol` | 非投资人 RMH 释放 | OpenZeppelin VestingWallet |
| Safe 多签 | Treasury 资金管理 | Gnosis Safe |

#### RMC 链

| 合约 | 功能 | 基于 |
|------|------|------|
| `USDR.sol` | RMC 生态稳定币 | OpenZeppelin ERC20 |

---

## 3. 跨链桥设计

### 3.1 跨链模式

采用 **Lock-and-Mint** 模式：

```
Deposit (Arbitrum → RMC):
用户 USDC → ArbUsdcVault 锁定 → Relayer 监听 → RMC 上 mint USDR

Withdraw (RMC → Arbitrum):
用户 burn USDR → Relayer 监听 → ArbUsdcVault 释放 USDC
```

### 3.2 ArbUsdcVault 合约

```solidity
// 核心功能
- deposit(uint256 amount)           // 用户存入 USDC
- withdraw(address to, uint256 amount, bytes signature)  // 管理员签名释放
- emergencyPause()                  // 紧急暂停
- setRelayer(address)               // 设置 Relayer 地址

// 事件
- event Deposited(address indexed user, uint256 amount, uint256 nonce)
- event Withdrawn(address indexed user, uint256 amount, uint256 nonce)
```

### 3.3 USDR 合约

USDR 必须实现与 USDC 相同的关键特性，以支持 x402 支付协议和 ERC-8004 AI Agent 生态。

**详细规格见**: `docs/RMC-USDR-Token-Spec.md`

```solidity
// 必须实现的标准
- ERC-20          // 基础代币标准
- ERC-2612        // Permit (链下签名授权)
- ERC-3009        // Transfer With Authorization (x402 核心依赖)

// 核心功能
- mint(address to, uint256 amount)  // 仅 MINTER_ROLE 可调用
- burn(uint256 amount)              // 用户销毁 (提款)
- decimals() returns 6              // 与 USDC 保持一致
- pause() / unpause()               // 紧急暂停

// ERC-3009 关键函数 (x402 必需)
- transferWithAuthorization(...)    // 授权转账
- receiveWithAuthorization(...)     // 接收转账 (防抢先交易)
- cancelAuthorization(...)          // 取消授权
- authorizationState(...)           // 查询 nonce 状态

// 事件
- event Burned(address indexed user, uint256 amount, uint256 nonce)
- event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce)
```

**x402 支付协议**: 允许通过 HTTP 402 状态码实现原生加密支付，AI Agent 可以自主支付获取服务。
**ERC-8004**: Trustless Agents 标准，定义 AI Agent 的链上身份、声誉和验证机制。

### 3.4 Relayer 设计

```
职责:
├── 监听 Arbitrum ArbUsdcVault.Deposited 事件
├── 等待足够区块确认 (建议 64 blocks)
├── 调用 RMC USDR.mint()
├── 记录已处理交易 (防重放)
└── 监听 RMC USDR.Burned 事件 (提款流程)

技术栈建议:
├── Node.js + ethers.js
├── 数据库: SQLite/PostgreSQL (记录状态)
└── 监控告警: 异常时通知管理员
```

### 3.5 安全措施

| 风险 | 应对措施 |
|------|----------|
| Relayer 私钥泄露 | 设置单次/每日 mint 上限 |
| 事件重放 | 合约记录已处理 nonce |
| 链重组 | 等待足够确认数 |
| 单点故障 | MVP 可接受，后期多 Relayer |

---

## 4. ICO 融资设计

### 4.1 融资参数

| 参数 | A 轮 | B 轮 |
|------|------|------|
| 目标金额 | 100 万 USDC | 1000 万 USDC |
| RMH 价格 | 1 USDC = 20 RMH | 1 USDC = 1~2 RMH |
| RMH 分配 | 2000 万 (20%) | 2000 万 (20%) |
| 切换方式 | 管理员手动 | 管理员手动结束 |

### 4.2 资金分配

```
投资人 USDC 入金
       │
       ├──── 40% ────▶ ArbUsdcVault (跨链至 RMC 作为基础流动性)
       │
       └──── 60% ────▶ Safe 多签钱包 (Treasury，运营资金)
```

### 4.3 CrowdDeposit 状态机

```
┌──────────┐    startRoundA()    ┌──────────┐
│ INACTIVE │ ──────────────────▶ │ ROUND_A  │
└──────────┘                     └────┬─────┘
                                      │ endRoundA()
                                      ▼
                                ┌───────────────┐    settleRoundA()    ┌──────────┐
                                │ ROUND_A_ENDED │ ───────────────────▶ │ ROUND_B  │
                                └───────────────┘    + startRoundB()   └────┬─────┘
                                                                            │ endRoundB()
                                                                            ▼
                                                                      ┌───────────────┐
                                                                      │ ROUND_B_ENDED │
                                                                      └───────┬───────┘
                                                                              │ settleRoundB()
                                                                              ▼
                                                                      ┌───────────────┐
                                                                      │   FINALIZED   │
                                                                      └───────────────┘
```

### 4.4 CrowdDeposit 合约

```solidity
// 核心功能
- invest(uint256 usdcAmount)        // 投资人入金
- startRoundA() / endRoundA()       // 管理员控制 A 轮
- startRoundB() / endRoundB()       // 管理员控制 B 轮
- settleRound(Round round)          // 结算：分配资金 + 记录 RMH 额度
- finalize()                        // 最终确认，启动 Vesting

// 状态查询
- currentRound()                    // 当前轮次
- roundTarget(Round)                // 目标金额
- roundRaised(Round)                // 已募金额
- investorAmount(address, Round)    // 投资人在某轮的投资额
- investorRMH(address)              // 投资人应得 RMH 总额
```

---

## 5. RMH 代币设计

### 5.1 基本信息

| 属性 | 值 |
|------|-----|
| 名称 | RMH |
| 总量 | 100,000,000 (1 亿) |
| 精度 | 18 decimals |
| 标准 | ERC20 + ERC20Votes |

### 5.2 分配方案

| 类别 | 比例 | 数量 | 释放规则 |
|------|------|------|----------|
| A 轮投资人 | 20% | 2000 万 | B 轮结束后 1 年线性释放 |
| B 轮投资人 | 20% | 2000 万 | B 轮结束后 1 年线性释放 |
| 开发者激励 | 20% | 2000 万 | Cliff 6 月 + 5 年线性释放 |
| 创作者回馈 | 10% | 1000 万 | Cliff 6 月 + 5 年线性释放 |
| 社群回馈 | 10% | 1000 万 | Cliff 6 月 + 5 年线性释放 |
| 运营 | 10% | 1000 万 | Cliff 6 月 + 5 年线性释放 |
| 储备 | 10% | 1000 万 | Cliff 6 月 + 5 年线性释放 |

### 5.3 释放时间线

```
        B轮结束        +6个月         +1年          +5.5年
           │            │             │              │
           ▼            ▼             ▼              ▼
    ───────────────────────────────────────────────────────▶
           │                          │
           │◀── 投资人 1年线性释放 ───▶│
           │
           │            │◀────── 非投资人 5年线性释放 ──────▶│
           │            │
           │◀─ Cliff ──▶│
```

### 5.4 RMH 合约功能

```solidity
// ERC20 基础
- transfer / transferFrom / approve  // 允许转让 (私下交易)
- balanceOf / totalSupply

// ERC20Votes (治理)
- delegate(address delegatee)        // 委托投票权
- getVotes(address account)          // 获取投票权重
- getPastVotes(address, blockNumber) // 历史投票权 (快照)

// 管理功能
- mint(address to, uint256 amount)   // 仅 Vesting 合约可调用
- setVestingContract(address)        // 设置 Vesting 合约地址
```

### 5.5 Vesting 合约

#### InvestorVesting (投资人)

```solidity
// 规则: B 轮结束后 1 年线性释放
- vestingStart     = B轮结束时间
- vestingDuration  = 365 days
- cliff            = 0

// 功能
- claim()                            // 投资人领取已释放的 RMH
- claimable(address)                 // 查询可领取数量
- released(address)                  // 已领取数量
- total(address)                     // 总额度
```

#### TeamVesting (非投资人)

```solidity
// 规则: Cliff 6 个月 + 5 年线性释放
- vestingStart     = B轮结束时间
- cliff            = 180 days
- vestingDuration  = 5 years

// 功能
- claim(category)                    // 按类别领取
- addBeneficiary(address, category, amount)  // 添加受益人
```

---

## 6. 治理设计

### 6.1 治理架构

```
┌─────────────────────────────────────────────────────────────┐
│                        治理层                                │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   ┌─────────────────┐         ┌─────────────────┐          │
│   │    Snapshot     │         │    Governor     │          │
│   │   (链下投票)     │         │   (链上投票)     │          │
│   │                 │         │                 │          │
│   │ - 免 Gas        │         │ - 强制执行      │          │
│   │ - 快速          │         │ - 完全去中心化   │          │
│   │ - MVP 推荐      │         │ - Arbitrum 友好 │          │
│   └────────┬────────┘         └────────┬────────┘          │
│            │                           │                    │
│            └───────────┬───────────────┘                    │
│                        ▼                                    │
│              ┌─────────────────┐                           │
│              │   Safe 多签     │                           │
│              │   (执行层)      │                           │
│              └────────┬────────┘                           │
│                       │                                     │
└───────────────────────│─────────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  Treasury    │ │ 合约参数调整  │ │ RMC 释放速度 │
│  资金支出    │ │              │ │   调整       │
└──────────────┘ └──────────────┘ └──────────────┘
```

### 6.2 投票权重

- 基于 RMH 持有量 (包括 Vesting 中未释放但已分配的)
- 使用 ERC20Votes 的 checkpoint 机制防止闪电贷攻击

### 6.3 治理事项

| 类别 | 示例 | 决策方式 |
|------|------|----------|
| 常规运营 | 小额支出 < 1万 USDC | Safe 多签直接执行 |
| 重大支出 | 大额支出 > 10万 USDC | Snapshot 投票 → Safe 执行 |
| 参数调整 | RMC 释放速度 | Governor 链上投票 |
| 紧急情况 | 安全漏洞修复 | Safe 多签直接执行 |

---

## 7. 安全考虑

### 7.1 合约安全

| 措施 | 说明 |
|------|------|
| OpenZeppelin 基础 | 使用经审计的标准库 |
| ReentrancyGuard | 防重入攻击 |
| Pausable | 紧急暂停功能 |
| AccessControl | 角色权限管理 |
| SafeERC20 | 安全的 ERC20 操作 |

### 7.2 运营安全

| 措施 | 说明 |
|------|------|
| 多签钱包 | Treasury 和关键操作使用 Safe |
| Relayer 限额 | 单次/每日 mint 上限 |
| 监控告警 | 异常交易自动告警 |
| 手动结算 | ICO 资金分配需管理员触发 |

### 7.3 法律合规

⚠️ **重要提醒**: ICO/代币融资在多数司法管辖区有监管要求，正式上线前请咨询法律顾问。

---

## 8. 技术栈建议

### 8.1 智能合约

```
开发框架: Hardhat / Foundry
语言: Solidity ^0.8.20
依赖: OpenZeppelin Contracts v5.x
测试: Hardhat Test / Forge Test
部署: Hardhat Ignition / Forge Script
```

### 8.2 Relayer

```
运行时: Node.js 18+
区块链交互: ethers.js v6
数据库: PostgreSQL (生产) / SQLite (开发)
监控: Prometheus + Grafana
```

### 8.3 前端

```
框架: Next.js 14+ / React 18+
Web3: wagmi + viem
钱包连接: RainbowKit / Web3Modal
UI: Tailwind CSS + shadcn/ui
```

---

## 9. 部署计划

### Phase 1: MVP (当前阶段)

- [ ] ArbUsdcVault 合约
- [ ] USDR 合约
- [ ] Relayer 基础版
- [ ] CrowdDeposit 合约
- [ ] RMH 合约
- [ ] Vesting 合约
- [ ] 前端 MVP

### Phase 2: 优化

- [ ] 链上治理 (Governor)
- [ ] 多 Relayer 支持
- [ ] 更完善的监控

### Phase 3: 扩展

- [ ] 支持更多源链
- [ ] RMC 生态应用集成
- [ ] RMC 主币释放机制

---

## 附录

### A. 参考资料

- [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts)
- [Gnosis Safe](https://safe.global/)
- [Snapshot](https://snapshot.org/)
- [Circle USDC](https://github.com/circlefin/stablecoin-evm)

### B. 相关地址 (待部署后填写)

| 合约 | Arbitrum | RMC |
|------|----------|-----|
| ArbUsdcVault | - | - |
| USDR | - | - |
| CrowdDeposit | - | - |
| RMH | - | - |
| InvestorVesting | - | - |
| TeamVesting | - | - |
| Safe (Treasury) | - | - |
