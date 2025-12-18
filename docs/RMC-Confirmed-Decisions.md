# RMC 项目关键决策确认

本文档记录所有已确认的关键设计决策。

---

## 1. 合约架构

### 1.1 可升级性

| 决策 | 不使用代理模式，合约不可升级 |
|------|------------------------------|

**理由**: 简单起见，降低复杂度和信任假设。

**影响**:
- 合约部署后无法修改逻辑
- 需要在测试阶段充分验证
- 如发现严重问题，需要部署新合约并迁移

---

### 1.2 合约层限额

| 决策 | USDR 添加单笔/每日 mint 上限，可设置为 0 表示不限额 |
|------|---------------------------------------------------|

```solidity
// USDR.sol 限额设计
uint256 public dailyMintLimit;    // 每日上限，0 = 不限
uint256 public singleMintLimit;   // 单笔上限，0 = 不限
uint256 public dailyMinted;       // 今日已 mint
uint256 public lastMintDay;       // 上次 mint 日期

function setMintLimits(uint256 _daily, uint256 _single) external onlyAdmin {
    dailyMintLimit = _daily;
    singleMintLimit = _single;
}

// mint 时检查
function _checkMintLimit(uint256 amount) internal {
    // 单笔限额检查 (0 = 不限)
    if (singleMintLimit > 0) {
        require(amount <= singleMintLimit, "Exceeds single limit");
    }

    // 每日限额检查 (0 = 不限)
    if (dailyMintLimit > 0) {
        uint256 today = block.timestamp / 1 days;
        if (today > lastMintDay) {
            dailyMinted = 0;
            lastMintDay = today;
        }
        require(dailyMinted + amount <= dailyMintLimit, "Exceeds daily limit");
        dailyMinted += amount;
    }
}
```

**建议初始值**:
- MVP: `singleMintLimit = 0`, `dailyMintLimit = 0` (不限额，快速测试)
- 生产: `singleMintLimit = 100,000 USDC`, `dailyMintLimit = 1,000,000 USDC`

---

### 1.3 退款机制

| 决策 | Vault 添加 refund 功能 |
|------|------------------------|

```solidity
// ArbUsdcVault.sol 退款设计

mapping(uint256 => bool) public refundedDeposits;

/**
 * @notice 退款未处理的 deposit (需要多签)
 * @param user 用户地址
 * @param amount 金额
 * @param nonce 原 deposit 的 nonce
 * @param signatures Relayer 多签
 */
function refund(
    address user,
    uint256 amount,
    uint256 nonce,
    bytes[] calldata signatures
) external whenPaused {
    // 不能重复退款
    require(!refundedDeposits[nonce], "Already refunded");
    // 不能退款已处理的
    require(!processedDeposits[nonce], "Already processed on RMC");

    // 验证多签
    _verifySignatures(...);

    refundedDeposits[nonce] = true;
    usdc.safeTransfer(user, amount);

    emit Refunded(user, amount, nonce);
}
```

**使用场景**:
- 合约暂停期间，为未完成的跨链交易退款
- 需要 Relayer 多签授权
- 仅在 paused 状态下可调用

---

### 1.4 Vesting 投票权

| 决策 | 锁仓代币无投票权 |
|------|------------------|

**理由**: 简单起见。

**影响**:
- 只有已领取到钱包的 RMH 才有投票权
- 投资人初期投票权较少，随释放逐渐增加
- RMH 合约使用标准 ERC20Votes，无需特殊处理

---

## 2. 跨链费用

### 2.1 费用模型

| 决策 | 跨链收费，费用可配置，用于 Relayer Gas |
|------|---------------------------------------|

```solidity
// ArbUsdcVault.sol 费用设计

uint256 public bridgeFeeRate;      // 费率，单位: 基点 (1 = 0.01%)
uint256 public minBridgeFee;       // 最低费用
uint256 public collectedFees;      // 累计收取的费用

/**
 * @notice 设置费用参数
 * @param _feeRate 费率基点 (100 = 1%)
 * @param _minFee 最低费用
 */
function setBridgeFee(uint256 _feeRate, uint256 _minFee) external onlyAdmin {
    require(_feeRate <= 1000, "Fee rate too high"); // 最高 10%
    bridgeFeeRate = _feeRate;
    minBridgeFee = _minFee;
}

function deposit(uint256 amount) external nonReentrant whenNotPaused {
    // 计算费用
    uint256 fee = (amount * bridgeFeeRate) / 10000;
    if (fee < minBridgeFee) {
        fee = minBridgeFee;
    }

    uint256 netAmount = amount - fee;

    usdc.safeTransferFrom(msg.sender, address(this), amount);
    collectedFees += fee;

    emit Deposited(msg.sender, netAmount, depositNonce++, block.timestamp, fee);
}

/**
 * @notice 提取收集的费用 (用于 Relayer Gas)
 */
function withdrawFees(address to, uint256 amount) external onlyAdmin {
    require(amount <= collectedFees, "Insufficient fees");
    collectedFees -= amount;
    usdc.safeTransfer(to, amount);
}
```

**建议初始值**:
- `bridgeFeeRate = 10` (0.1%)
- `minBridgeFee = 1 USDC`

**费用用途**:
- 覆盖 Relayer 在 RMC 链上的 Gas 费用
- 运营成本
- 可通过 DAO 调整

---

## 3. 灾难恢复

### 3.1 RMC 链停止预案

| 决策 | 简单方案：链停止时获取 USDR 快照，手动退款 |
|------|-------------------------------------------|

**流程**:
```
1. RMC 链停止运行
2. 获取最后一个区块的 USDR 持有者快照
3. 导出持有者地址和余额列表
4. 暂停 Vault 合约
5. 管理员通过多签，按快照逐个退款
6. 用户无需操作，等待退款即可

技术实现:
├── 使用 Subgraph 或 RPC 查询最后状态
├── 导出为 CSV/JSON
├── 编写批量退款脚本
└── 多签批准执行
```

**不需要复杂的**:
- 自动检测链状态
- 自动触发退款
- 用户自助领取

---

### 3.2 私钥泄露应对

| 决策 | 暂停 + 更换 Relayer 地址 |
|------|--------------------------|

```solidity
// USDR.sol 和 ArbUsdcVault.sol 都需要

// 1. 紧急暂停
function pause() external onlyAdmin {
    _pause();
}

// 2. 更换 Relayer
function updateRelayer(address newRelayer) external onlyAdmin {
    revokeRole(RELAYER_ROLE, oldRelayer);
    grantRole(RELAYER_ROLE, newRelayer);
    emit RelayerUpdated(oldRelayer, newRelayer);
}

// 如果是多签模式，需要更新所有 Relayer
function replaceRelayers(
    address[] calldata oldRelayers,
    address[] calldata newRelayers
) external onlyAdmin {
    for (uint i = 0; i < oldRelayers.length; i++) {
        revokeRole(RELAYER_ROLE, oldRelayers[i]);
    }
    for (uint i = 0; i < newRelayers.length; i++) {
        grantRole(RELAYER_ROLE, newRelayers[i]);
    }
}
```

**应急流程**:
1. 发现私钥泄露
2. 立即调用 `pause()` 暂停合约
3. 评估是否有资金损失
4. 准备新的 Relayer 私钥
5. 调用 `replaceRelayers()` 更换
6. 调用 `unpause()` 恢复服务

---

### 3.3 合约安全策略

| 决策 | 简化 + 审计 + 使用成熟方案 |
|------|---------------------------|

**原则**:
- 简化合约功能，减少攻击面
- 充分测试，包括边界条件
- 使用 OpenZeppelin 等成熟库
- 正式上线前进行安全审计
- 不自己重新实现已有成熟方案

**测试要求**:
- 单元测试覆盖率 > 90%
- 集成测试覆盖主要流程
- Fuzzing 测试边界条件
- 测试网长期运行

---

## 4. RMC 主币释放机制

### 4.1 基本参数

| 参数 | 值 |
|------|-----|
| RMC 总量 | 10 亿枚 |
| 释放起点 | B 轮结束后 |
| 基础释放速度 | 每年 1 亿枚 |
| 最大释放速度 | 每年 2 亿枚 (需 DAO 投票) |
| 释放周期 | 10 年 |
| 分配方式 | 按 RMH 持有比例分配 |

### 4.2 释放合约设计

```solidity
// RMCDistributor.sol (部署在 RMC 链)

contract RMCDistributor {
    IERC20 public rmc;           // RMC 主币
    IERC20 public rmh;           // RMH 代币 (需要跨链读取或使用快照)

    uint256 public constant TOTAL_RELEASE = 1_000_000_000 * 1e18;  // 10 亿
    uint256 public constant BASE_YEARLY = 100_000_000 * 1e18;      // 1 亿/年
    uint256 public constant MAX_YEARLY = 200_000_000 * 1e18;       // 2 亿/年
    uint256 public constant RELEASE_DURATION = 10 * 365 days;      // 10 年

    uint256 public releaseStartTime;    // B 轮结束时间
    uint256 public yearlyReleaseRate;   // 当前年释放速度
    uint256 public totalReleased;       // 已释放总量
    uint256 public lastReleaseTime;     // 上次释放时间

    // RMH 持有快照 (定期从 Arbitrum 同步)
    mapping(address => uint256) public rmhSnapshot;
    uint256 public rmhTotalSnapshot;
    uint256 public snapshotBlock;

    constructor(address _rmc, uint256 _startTime) {
        rmc = IERC20(_rmc);
        releaseStartTime = _startTime;
        yearlyReleaseRate = BASE_YEARLY;
        lastReleaseTime = _startTime;
    }

    /**
     * @notice 更新 RMH 持有快照 (由管理员定期更新)
     */
    function updateSnapshot(
        address[] calldata holders,
        uint256[] calldata balances,
        uint256 total,
        uint256 blockNumber
    ) external onlyAdmin {
        require(blockNumber > snapshotBlock, "Old snapshot");

        // 清除旧快照 (简化版，生产可用 Merkle Tree)
        // ...

        for (uint i = 0; i < holders.length; i++) {
            rmhSnapshot[holders[i]] = balances[i];
        }
        rmhTotalSnapshot = total;
        snapshotBlock = blockNumber;
    }

    /**
     * @notice 计算并释放 RMC
     */
    function release() external {
        require(block.timestamp >= releaseStartTime, "Not started");
        require(totalReleased < TOTAL_RELEASE, "All released");

        uint256 elapsed = block.timestamp - lastReleaseTime;
        uint256 toRelease = (yearlyReleaseRate * elapsed) / 365 days;

        if (totalReleased + toRelease > TOTAL_RELEASE) {
            toRelease = TOTAL_RELEASE - totalReleased;
        }

        totalReleased += toRelease;
        lastReleaseTime = block.timestamp;

        // 按比例分配给 RMH 持有者
        // 这里简化处理，实际可用 Merkle Distributor 模式
        emit Released(toRelease, block.timestamp);
    }

    /**
     * @notice 用户领取 RMC
     */
    function claim() external {
        uint256 userShare = rmhSnapshot[msg.sender];
        require(userShare > 0, "No RMH balance");

        uint256 claimable = (totalReleased * userShare) / rmhTotalSnapshot;
        uint256 claimed = userClaimed[msg.sender];
        uint256 pending = claimable - claimed;

        require(pending > 0, "Nothing to claim");

        userClaimed[msg.sender] = claimable;
        rmc.transfer(msg.sender, pending);

        emit Claimed(msg.sender, pending);
    }

    /**
     * @notice DAO 调整释放速度
     */
    function setYearlyRate(uint256 newRate) external onlyGovernance {
        require(newRate >= BASE_YEARLY, "Below minimum");
        require(newRate <= MAX_YEARLY, "Above maximum");
        yearlyReleaseRate = newRate;
        emit ReleaseRateUpdated(newRate);
    }
}
```

### 4.3 快照同步机制

由于 RMH 在 Arbitrum，RMC 释放在 RMC 链，需要跨链同步数据：

```
方案: 定期快照 + 管理员更新

流程:
1. 每周（或每月）在 Arbitrum 上获取 RMH 持有快照
2. 使用 Subgraph 导出持有者列表
3. 管理员调用 updateSnapshot 更新到 RMC 链
4. 用户根据快照领取 RMC

简化考虑:
├── 不做实时跨链同步
├── 快照频率可调 (周/月)
├── 生产环境可升级为 Merkle Tree 方案
└── 或使用跨链消息协议 (LayerZero 等)
```

### 4.4 释放时间表

```
年份    基础释放    最大释放(需DAO投票)
Year 1:  1 亿 RMC   2 亿 RMC
Year 2:  1 亿 RMC   2 亿 RMC
Year 3:  1 亿 RMC   2 亿 RMC
...
Year 10: 1 亿 RMC   2 亿 RMC
---------------------------------
Total:  10 亿 RMC

如果每年都按最大速度释放:
├── 5 年释放完毕
└── 需要 DAO 每年投票批准加速
```

---

## 5. 文档更新清单

以下文档需要根据本决策更新：

| 文档 | 更新内容 |
|------|----------|
| `RMC-CrossChain-ICO-Solution.md` | 添加费用模型、限额机制 |
| `RMC-MultiSig-Relayer-Design.md` | 添加退款功能 |
| `RMC-USDR-Token-Spec.md` | 添加限额机制 |
| `RMC-Risk-Checklist.md` | 标记已解决的事项 |
| 新建 `RMC-Token-Release.md` | RMC 主币释放机制详细设计 |

---

## 6. 确认签署

| 事项 | 决策 | 确认 |
|------|------|------|
| 合约可升级性 | 不使用代理，不可升级 | ✅ |
| 合约层限额 | 添加，可设为 0 | ✅ |
| 退款机制 | Vault 添加 refund | ✅ |
| Vesting 投票权 | 锁仓无投票权 | ✅ |
| 跨链费用 | 收费，可配置 | ✅ |
| RMC 链停止预案 | 快照 + 手动退款 | ✅ |
| 私钥泄露应对 | 暂停 + 更换地址 | ✅ |
| 合约安全策略 | 简化 + 审计 + 成熟方案 | ✅ |
| RMC 主币释放 | 10年释放，按RMH比例分配 | ✅ |
