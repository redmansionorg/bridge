# RMC 项目风险与待办事项清单

本文档汇总了方案审查过程中发现的潜在风险、遗漏事项和待确认问题。

---

## 1. 合约层面

### 1.1 ⚠️ 合约可升级性 (重要)

**问题**: 当前设计未明确是否需要可升级合约

```
考虑点:
├── 智能合约一旦部署难以修改
├── 如发现 bug 或需要新功能，不可升级合约会很麻烦
├── 但可升级合约引入额外的信任假设和复杂性
└── 需要权衡

建议方案:
├── USDR: 使用 UUPS 代理模式 (推荐)
│   └── 稳定币是长期运行的核心资产，需要升级能力
│
├── ArbUsdcVault: 使用 UUPS 代理模式 (推荐)
│   └── 锁仓大量资金，需要修复能力
│
├── RMH: 不可升级 (或 UUPS)
│   └── 权益代币，不可升级增加信任度
│
├── CrowdDeposit: 不可升级
│   └── ICO 结束后不再使用
│
└── Vesting: 不可升级
    └── 逻辑简单，结束后不再使用

实现:
├── OpenZeppelin UUPS Proxy
├── Timelock 控制升级 (如 48 小时延迟)
└── 升级需要多签批准
```

**待确认**: 是否采用可升级合约？哪些合约需要？

---

### 1.2 ⚠️ 合约限额机制 (重要)

**问题**: 当前限额设计仅在 Relayer 层，未在合约层实现

```
风险:
├── Relayer 被攻破后，攻击者可无限 mint USDR
└── 合约层缺乏最后一道防线

建议: 在 USDR 合约中添加限额

// USDR.sol
uint256 public dailyMintLimit;        // 每日 mint 上限
uint256 public singleMintLimit;       // 单笔 mint 上限
uint256 public dailyMinted;           // 今日已 mint
uint256 public lastMintDay;           // 上次 mint 的日期

function mint(...) {
    // 检查单笔限额
    require(amount <= singleMintLimit, "Exceeds single limit");

    // 检查每日限额
    uint256 today = block.timestamp / 1 days;
    if (today > lastMintDay) {
        dailyMinted = 0;
        lastMintDay = today;
    }
    require(dailyMinted + amount <= dailyMintLimit, "Exceeds daily limit");
    dailyMinted += amount;

    _mint(to, amount);
}

// 管理员可调整限额 (建议通过 Timelock)
function setLimits(uint256 _daily, uint256 _single) external onlyAdmin {
    dailyMintLimit = _daily;
    singleMintLimit = _single;
}
```

**待确认**: MVP 阶段的限额参数？(建议: 单笔 10 万，每日 100 万 USDC)

---

### 1.3 ⚠️ 紧急暂停后的恢复机制

**问题**: 当合约暂停后，正在处理中的跨链交易如何处理？

```
场景:
1. 用户 A 在 Arbitrum 存入 10,000 USDC
2. Relayer 监听到事件，准备 mint
3. 发现异常，管理员紧急暂停 USDR 合约
4. 用户 A 的 USDR 无法 mint
5. 用户 A 如何取回 USDC？

解决方案:

方案 A: 退款机制 (推荐)
├── ArbUsdcVault 添加 refund 功能
├── 管理员可为未处理的 deposit 发起退款
├── 需要记录哪些 deposit 已处理/未处理
└── 合约设计:

function refund(
    address user,
    uint256 amount,
    uint256 nonce,
    bytes[] calldata signatures  // 多签
) external whenPaused {
    require(!processedDeposits[nonce], "Already processed");
    require(!refundedDeposits[nonce], "Already refunded");

    // 验证多签...

    refundedDeposits[nonce] = true;
    usdc.safeTransfer(user, amount);

    emit Refunded(user, amount, nonce);
}

方案 B: 用户自助退款 (更去中心化)
├── 设置超时时间 (如 7 天)
├── 超时未处理的 deposit 用户可自行取回
├── 合约设计:

function claimRefund(uint256 nonce) external {
    Deposit memory d = deposits[nonce];
    require(d.user == msg.sender, "Not your deposit");
    require(!processedDeposits[nonce], "Already processed");
    require(block.timestamp > d.timestamp + REFUND_DELAY, "Too early");

    refundedDeposits[nonce] = true;
    usdc.safeTransfer(msg.sender, d.amount);
}
```

**待确认**: 采用哪种退款机制？超时时间设置多长？

---

### 1.4 ⚠️ ICO 资金安全 (CrowdDeposit)

**问题**: ICO 期间资金存放在 CrowdDeposit 合约中，需要确保安全

```
风险点:
├── 结算前资金在合约中，如果合约有漏洞可能被盗
├── 结算操作是手动的，可能出现操作失误
└── A 轮和 B 轮之间资金状态管理

建议:
1. 投资时直接转入 Safe，而非停留在合约
   ├── 减少合约持有资金的时间
   └── 但会增加 Gas 成本

2. 或者: 尽快结算
   ├── A 轮结束后立即结算，不要等 B 轮
   └── 减少资金暴露窗口

3. 添加紧急提取功能 (仅限严重漏洞时使用)
   ├── 需要 Timelock + 多签
   └── 提取后资金转入 Safe
```

---

### 1.5 ⚠️ Vesting 合约的投票权

**问题**: 锁仓中的 RMH 是否应该有投票权？

```
当前设计: "基于 RMH 持有量 (包括 Vesting 中未释放但已分配的)"

但标准的 ERC20Votes 只统计钱包余额，需要额外处理:

方案 A: 简化版 - 只有已领取的 RMH 有投票权
├── 实现简单
├── 但投资人初期没有投票权
└── 可能不公平

方案 B: Vesting 合约集成投票权
├── Vesting 合约实现 delegate 功能
├── 锁仓的代币也计入投票权
├── 复杂度较高
└── 推荐，更公平

实现方式:
// VestingWithVotes.sol
contract InvestorVesting is IVotes {
    // 将未释放的代币投票权委托给某地址
    function delegate(address delegatee) external {
        // 更新 RMH 合约的投票权
    }
}

或者:

// RMH 合约支持查询 Vesting 余额
function getVotes(address account) public view returns (uint256) {
    return balanceOf(account) + vestingContract.lockedBalance(account);
}
```

**待确认**: Vesting 中的代币是否计入投票权？

---

## 2. 跨链机制

### 2.1 ⚠️ RMC 链的可靠性 (重要)

**问题**: RMC 是 POA 链，验证者可信度如何保证？

```
风险:
├── POA 验证者可以审查交易
├── POA 验证者可以回滚区块 (如果合谋)
├── 如果 RMC 链停止出块，USDR 无法流通
└── 用户资金可能被困

缓解措施:
1. 验证者多元化
   ├── 多个独立验证者
   └── 地理分布

2. 提款保障
   ├── 用户随时可以 burn USDR 提款
   ├── 确保 Relayer 高可用
   └── 考虑: 如果 RMC 完全停止，用户如何取回 USDC？

3. 透明度
   ├── 公开验证者身份
   ├── 公开出块规则
   └── 监控出块情况
```

**待确认**: RMC 链的验证者机制和备份方案？

---

### 2.2 ⚠️ 跨链消息一致性

**问题**: 如何确保 Arbitrum 和 RMC 的数据一致？

```
场景:
├── Arbitrum 上 deposit 成功
├── Relayer 尝试在 RMC mint
├── RMC 交易失败 (Gas 不足、网络问题等)
├── 重试多次仍失败
└── 两边数据不一致

需要的机制:
1. 明确的重试策略
   ├── 最大重试次数
   ├── 重试间隔 (指数退避)
   └── 超过重试后的处理

2. 手动干预流程
   ├── 管理员手动处理失败任务
   ├── 手动触发 mint 的界面/脚本
   └── 手动退款流程

3. 对账机制
   ├── 定期核对两边数据
   ├── Vault 锁仓量 == USDR 流通量
   └── 发现差异时告警
```

---

### 2.3 ⚠️ Relayer 资金管理

**问题**: Relayer 需要在 RMC 链上有 Gas 费

```
需要考虑:
├── Relayer 钱包需要 RMC 原生代币支付 Gas
├── 如何充值？
├── 余额不足时如何告警？
├── 是否需要自动充值机制？

建议:
1. 监控 Relayer 钱包余额
2. 余额低于阈值时告警
3. 预留足够的 Gas 费用
4. 考虑 Gas 费报销机制
```

---

## 3. 前端与用户体验

### 3.1 ⚠️ 跨链状态展示

**问题**: 用户如何知道跨链交易的真实状态？

```
需要展示:
├── 源链交易确认数 (0/64)
├── Relayer 处理状态
├── 目标链交易状态
└── 预计完成时间

技术实现:
├── 前端轮询 Relayer API
├── 或使用 WebSocket 推送
└── 需要 Relayer 提供详细的状态 API
```

---

### 3.2 ⚠️ 错误处理与用户引导

**问题**: 交易失败时用户该怎么办？

```
需要覆盖的场景:
├── 钱包余额不足
├── 授权 (Approve) 失败
├── 交易 Gas 估算失败
├── 交易被回滚
├── 跨链长时间 Pending
└── 跨链最终失败

每种场景需要:
├── 清晰的错误提示
├── 可能的解决方案
└── 客服/帮助入口
```

---

### 3.3 ⚠️ 交易确认与签名请求

**问题**: 用户签名前应该看到什么信息？

```
最佳实践:
├── 显示交易详情 (金额、接收地址、Gas 费)
├── 风险提示 (首次交互的合约)
├── 估算的 Gas 费用
└── 交易模拟结果 (如可能)

可选功能:
├── 交易模拟 (使用 Tenderly 等)
├── 合约安全检查 (是否已审计)
└── 大额交易二次确认
```

---

## 4. 运营与监控

### 4.1 ⚠️ 监控指标完善

**需要监控的关键指标**:

```
跨链桥:
├── Vault 锁仓总量
├── USDR 流通总量
├── 两者差值 (应该相等)
├── Pending 交易数量
├── 平均处理时间
├── 失败交易数量
└── Relayer 钱包余额

ICO:
├── 各轮募集进度
├── 投资人数量
├── 大额投资告警
└── 异常行为检测

RMH:
├── 总供应量
├── 流通量
├── 持有者数量
├── 大额转账告警
└── Vesting 释放进度

系统健康:
├── Relayer 在线状态
├── RPC 节点可用性
├── 数据库连接状态
├── API 响应时间
└── 错误率
```

---

### 4.2 ⚠️ 灾难恢复计划

**问题**: 如果发生严重问题，如何恢复？

```
场景 1: Relayer 服务器故障
├── 备份服务器接管
├── 数据库恢复
└── 处理期间积压的交易

场景 2: 私钥泄露
├── 立即暂停合约
├── 更换 Relayer 地址
├── 评估损失
└── 恢复服务

场景 3: 合约漏洞
├── 暂停合约
├── 评估影响范围
├── 部署修复版本 (如可升级)
├── 用户补偿方案
└── 事后复盘

需要准备:
├── 紧急联系人清单
├── 操作 Runbook
├── 备份私钥存放位置
├── 恢复演练计划
└── 用户沟通模板
```

---

### 4.3 ⚠️ 审计与测试

**问题**: 上线前需要哪些验证？

```
合约审计:
├── 内部代码审查
├── 第三方安全审计 (推荐 2 家以上)
├── 形式化验证 (可选)
└── Bug Bounty 计划

测试覆盖:
├── 单元测试 (>90% 覆盖率)
├── 集成测试
├── 端到端测试
├── 压力测试
├── 混沌测试 (模拟故障)
└── Testnet 长时间运行

测试网部署:
├── Arbitrum Sepolia
├── RMC Testnet
├── 完整功能测试
└── 用户 Beta 测试
```

---

## 5. 经济模型

### 5.1 ⚠️ 费用模型

**问题**: 跨链是否收费？谁承担 Gas？

```
当前设计未明确:
├── 跨链是否收取手续费？
├── 如果收费，费率多少？
├── 费用归谁？
├── Relayer 的 Gas 费谁承担？

建议:
方案 A: 免费跨链
├── 用户只承担源链 Gas
├── Relayer Gas 由项目方承担
├── 适合初期推广

方案 B: 收取手续费
├── 例如 0.1% 手续费
├── 费用进入 Treasury
├── 用于覆盖 Relayer 成本

方案 C: 最小费用
├── 收取固定费用 (如 1 USDC)
├── 覆盖 Gas 成本
├── 不以盈利为目的
```

**待确认**: MVP 阶段的费用策略？

---

### 5.2 ⚠️ RMH 与 RMC 主币的关系

**问题**: 文档提到 "RMH 用于获得 RMC 主币持续释放"，具体机制是什么？

```
需要明确:
├── RMC 主币总量是多少？
├── 如何分配给 RMH 持有者？
├── 释放周期和规则？
├── 释放合约如何设计？
├── 与 RMH Vesting 的关系？

这部分可能需要单独的设计文档。
```

**待确认**: RMC 主币释放机制的详细设计？

---

## 6. 其他待确认事项

### 6.1 测试网选择

```
├── Arbitrum: Sepolia Testnet
└── RMC: 需要搭建测试网或使用开发网
```

### 6.2 部署顺序

```
建议顺序:
1. RMC 链: USDR
2. Arbitrum: ArbUsdcVault
3. Arbitrum: RMH
4. Arbitrum: Vesting 合约
5. Arbitrum: CrowdDeposit
6. 配置各合约权限
7. 部署 Relayer
8. 部署前端
9. 端到端测试
10. 主网部署
```

### 6.3 时区与时间处理

```
合约中的时间:
├── block.timestamp 是 UTC
├── Vesting 开始时间如何设置？
├── 日期边界如何处理？(每日限额)
└── 前端显示用户本地时区
```

### 6.4 国际化内容

```
除了 UI 翻译，还需考虑:
├── 法律条款 (Terms of Service)
├── 隐私政策
├── 风险提示
├── 帮助文档
└── 错误消息
```

---

## 7. 优先级排序 (已更新)

> **更新日期**: 所有关键决策已确认，详见 `docs/RMC-Confirmed-Decisions.md`

### P0 - 必须在 MVP 前解决

| 事项 | 状态 | 决策 |
|------|------|------|
| 合约可升级性决策 | ✅ 已确认 | 不使用代理，不可升级 |
| 合约层限额机制 | ✅ 已确认 | 添加，可设为 0 不限额 |
| 退款/回滚机制 | ✅ 已确认 | Vault 添加 refund 功能 |
| Relayer 多签 | ✅ 已设计 | M/N 可配置 |
| USDR ERC-3009 支持 | ✅ 已设计 | 支持 x402 |

### P1 - 重要但可迭代

| 事项 | 状态 | 决策 |
|------|------|------|
| Vesting 投票权设计 | ✅ 已确认 | 锁仓无投票权 |
| 费用模型 | ✅ 已确认 | 收费，可配置，用于 Relayer Gas |
| RMC 链停止预案 | ✅ 已确认 | 快照 + 手动退款 |
| 灾难恢复计划 | ✅ 已确认 | 暂停 + 更换 Relayer |
| 监控指标完善 | 待实现 | - |

### P2 - 后续优化

| 事项 | 状态 | 决策 |
|------|------|------|
| RMC 主币释放机制 | ✅ 已确认 | 10年释放，按 RMH 比例分配 |
| 交易模拟功能 | 待评估 | - |
| Bug Bounty 计划 | 待制定 | - |

---

## 8. 下一步行动建议

1. ~~**确认上述待确认事项**~~ ✅ 已完成
2. ~~**更新相关设计文档**~~ ✅ 已完成
3. **开始合约开发** (优先核心合约)
   - USDR.sol (含 ERC-3009, 限额, 多签)
   - ArbUsdcVault.sol (含费用, 退款, 多签)
   - RMH.sol
   - Vesting 合约
   - CrowdDeposit.sol
4. **搭建测试环境**
5. **制定审计计划**

---

## 9. 相关文档索引

| 文档 | 说明 |
|------|------|
| `RMC-Confirmed-Decisions.md` | **所有关键决策汇总** |
| `RMC-CrossChain-ICO-Solution.md` | 技术方案总览 |
| `RMC-USDR-Token-Spec.md` | USDR 代币规格 (ERC-3009) |
| `RMC-MultiSig-Relayer-Design.md` | Relayer 多签设计 |
| `RMC-Relayer-Architecture.md` | Relayer 架构 |
| `RMC-Frontend-Architecture.md` | 前端架构 |
| `RMC-Subgraph-Schema.md` | Subgraph 索引 |
| `RMC-UI-Requirements.md` | UI 需求 |
