# Relayer 多签机制设计

## 1. 设计目标

在合约层面预留多签能力，支持灵活配置 M/N 参数：

- **MVP 阶段**: 1/1 (单签，快速启动)
- **生产环境**: 2/3 或 3/5 (多签，增强安全)

## 2. 方案选择

### 2.1 方案对比

| 方案 | 适用场景 | 优点 | 缺点 |
|------|----------|------|------|
| **合约内置多签** | Relayer 自动化 | 灵活、可调 M/N | 需自己实现 |
| **Safe 多签钱包** | 人工审批 | 成熟、UI 完善 | 不适合自动化 |
| **链下聚合签名** | 高频交易 | Gas 低 | 实现复杂 |

### 2.2 推荐方案

**合约内置轻量多签** + **链下签名聚合**

```
流程:
┌─────────────────────────────────────────────────────────────────────┐
│                                                                     │
│   1. 多个 Relayer 节点监听到同一个 Deposit 事件                       │
│                                                                     │
│   2. 每个 Relayer 独立生成签名                                       │
│      ├── Relayer A: sign(mint, user, amount, nonce) → sigA         │
│      ├── Relayer B: sign(mint, user, amount, nonce) → sigB         │
│      └── Relayer C: sign(mint, user, amount, nonce) → sigC         │
│                                                                     │
│   3. 聚合器收集足够签名 (M 个)                                       │
│      └── 当收集到 M 个签名后，提交到链上                              │
│                                                                     │
│   4. 合约验证签名                                                    │
│      ├── 检查签名数量 >= M                                          │
│      ├── 检查签名者都是授权的 Relayer                                │
│      ├── 检查无重复签名                                              │
│      └── 执行 mint                                                  │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

## 3. 合约设计

### 3.1 USDR 合约修改

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

contract USDR is ERC20, ERC20Burnable, ERC20Pausable, ERC20Permit, AccessControl {
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    // 多签配置
    uint256 public requiredSignatures;  // M (需要的签名数)
    uint256 public totalRelayers;       // N (总 Relayer 数)

    // 防重放
    mapping(bytes32 => bool) public processedMints;

    // 事件
    event MintExecuted(
        address indexed to,
        uint256 amount,
        bytes32 indexed sourceChain,
        bytes32 indexed sourceTxHash,
        uint256 signaturesCount
    );
    event RelayerConfigUpdated(uint256 required, uint256 total);

    constructor()
        ERC20("USD RMC", "USDR")
        ERC20Permit("USDR")
    {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);

        // MVP 默认 1/1
        requiredSignatures = 1;
        totalRelayers = 1;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    // ==================== 多签 Mint ====================

    /**
     * @notice 多签 mint，需要 M 个 Relayer 签名
     * @param to 接收地址
     * @param amount 金额
     * @param sourceChain 源链标识 (如 keccak256("arbitrum"))
     * @param sourceTxHash 源链交易哈希
     * @param sourceNonce 源链 nonce
     * @param signatures Relayer 签名数组
     */
    function mintWithSignatures(
        address to,
        uint256 amount,
        bytes32 sourceChain,
        bytes32 sourceTxHash,
        uint256 sourceNonce,
        bytes[] calldata signatures
    ) external whenNotPaused {
        // 1. 检查签名数量
        require(
            signatures.length >= requiredSignatures,
            "Insufficient signatures"
        );

        // 2. 构造消息哈希
        bytes32 mintId = keccak256(abi.encodePacked(
            sourceChain,
            sourceTxHash,
            sourceNonce
        ));

        // 3. 检查是否已处理
        require(!processedMints[mintId], "Already processed");

        // 4. 构造签名消息
        bytes32 messageHash = keccak256(abi.encodePacked(
            block.chainid,
            address(this),
            to,
            amount,
            sourceChain,
            sourceTxHash,
            sourceNonce
        ));
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        // 5. 验证签名
        address[] memory signers = new address[](signatures.length);
        for (uint256 i = 0; i < signatures.length; i++) {
            address signer = ethSignedHash.recover(signatures[i]);

            // 检查是否是授权的 Relayer
            require(hasRole(RELAYER_ROLE, signer), "Invalid signer");

            // 检查无重复签名
            for (uint256 j = 0; j < i; j++) {
                require(signers[j] != signer, "Duplicate signature");
            }
            signers[i] = signer;
        }

        // 6. 标记已处理
        processedMints[mintId] = true;

        // 7. 执行 mint
        _mint(to, amount);

        emit MintExecuted(to, amount, sourceChain, sourceTxHash, signatures.length);
    }

    /**
     * @notice 简化版 mint (单签，向后兼容)
     * @dev 当 requiredSignatures = 1 时可用，等同于普通 mint
     */
    function mint(address to, uint256 amount) external onlyRole(RELAYER_ROLE) whenNotPaused {
        require(requiredSignatures == 1, "Use mintWithSignatures");
        _mint(to, amount);
    }

    // ==================== 管理功能 ====================

    /**
     * @notice 更新多签配置
     * @param _required 需要的签名数 (M)
     * @param _total 总 Relayer 数 (N)
     */
    function updateRelayerConfig(
        uint256 _required,
        uint256 _total
    ) external onlyRole(ADMIN_ROLE) {
        require(_required > 0, "Required must be > 0");
        require(_required <= _total, "Required must be <= total");

        requiredSignatures = _required;
        totalRelayers = _total;

        emit RelayerConfigUpdated(_required, _total);
    }

    /**
     * @notice 添加 Relayer
     */
    function addRelayer(address relayer) external onlyRole(ADMIN_ROLE) {
        grantRole(RELAYER_ROLE, relayer);
    }

    /**
     * @notice 移除 Relayer
     */
    function removeRelayer(address relayer) external onlyRole(ADMIN_ROLE) {
        revokeRole(RELAYER_ROLE, relayer);
    }

    /**
     * @notice 获取所有 Relayer 数量
     */
    function getRelayerCount() external view returns (uint256) {
        return getRoleMemberCount(RELAYER_ROLE);
    }

    // ==================== Pausable ====================

    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }

    // ==================== Override ====================

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Pausable) {
        super._update(from, to, value);
    }
}
```

### 3.2 ArbUsdcVault 修改 (提款多签)

提款场景也需要多签保护：

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

contract ArbUsdcVault is ReentrancyGuard, Pausable, AccessControl {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    IERC20 public immutable usdc;

    // 多签配置
    uint256 public requiredSignatures;
    uint256 public totalRelayers;

    // Nonce 管理
    uint256 public depositNonce;
    mapping(bytes32 => bool) public processedWithdrawals;

    // 事件
    event Deposited(
        address indexed user,
        uint256 amount,
        uint256 indexed nonce,
        uint256 timestamp
    );
    event Withdrawn(
        address indexed user,
        uint256 amount,
        bytes32 indexed sourceChain,
        bytes32 indexed sourceTxHash,
        uint256 signaturesCount
    );

    constructor(address _usdc) {
        usdc = IERC20(_usdc);
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);

        requiredSignatures = 1;
        totalRelayers = 1;
    }

    // ==================== 存款 (无需多签) ====================

    /**
     * @notice 用户存入 USDC
     */
    function deposit(uint256 amount) external nonReentrant whenNotPaused {
        require(amount > 0, "Amount must be > 0");

        usdc.safeTransferFrom(msg.sender, address(this), amount);

        uint256 nonce = depositNonce++;

        emit Deposited(msg.sender, amount, nonce, block.timestamp);
    }

    // ==================== 提款 (多签) ====================

    /**
     * @notice 多签提款
     */
    function withdrawWithSignatures(
        address to,
        uint256 amount,
        bytes32 sourceChain,      // keccak256("rmc")
        bytes32 sourceTxHash,     // RMC 上 burn 的交易哈希
        uint256 sourceNonce,
        bytes[] calldata signatures
    ) external nonReentrant whenNotPaused {
        require(signatures.length >= requiredSignatures, "Insufficient signatures");

        bytes32 withdrawId = keccak256(abi.encodePacked(
            sourceChain,
            sourceTxHash,
            sourceNonce
        ));

        require(!processedWithdrawals[withdrawId], "Already processed");

        bytes32 messageHash = keccak256(abi.encodePacked(
            block.chainid,
            address(this),
            to,
            amount,
            sourceChain,
            sourceTxHash,
            sourceNonce
        ));
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        address[] memory signers = new address[](signatures.length);
        for (uint256 i = 0; i < signatures.length; i++) {
            address signer = ethSignedHash.recover(signatures[i]);
            require(hasRole(RELAYER_ROLE, signer), "Invalid signer");

            for (uint256 j = 0; j < i; j++) {
                require(signers[j] != signer, "Duplicate signature");
            }
            signers[i] = signer;
        }

        processedWithdrawals[withdrawId] = true;

        usdc.safeTransfer(to, amount);

        emit Withdrawn(to, amount, sourceChain, sourceTxHash, signatures.length);
    }

    // ==================== 管理功能 ====================

    function updateRelayerConfig(uint256 _required, uint256 _total) external onlyRole(ADMIN_ROLE) {
        require(_required > 0 && _required <= _total, "Invalid config");
        requiredSignatures = _required;
        totalRelayers = _total;
    }

    function addRelayer(address relayer) external onlyRole(ADMIN_ROLE) {
        grantRole(RELAYER_ROLE, relayer);
    }

    function removeRelayer(address relayer) external onlyRole(ADMIN_ROLE) {
        revokeRole(RELAYER_ROLE, relayer);
    }

    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }

    /**
     * @notice 紧急提款 (仅限 Admin，需要多签或 Timelock)
     */
    function emergencyWithdraw(address to, uint256 amount) external onlyRole(ADMIN_ROLE) {
        usdc.safeTransfer(to, amount);
    }
}
```

## 4. Relayer 节点设计

### 4.1 多节点架构

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          Multi-Relayer Architecture                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                       │
│   │  Relayer A  │  │  Relayer B  │  │  Relayer C  │                       │
│   │  (Node 1)   │  │  (Node 2)   │  │  (Node 3)   │                       │
│   │             │  │             │  │             │                       │
│   │  私钥 A     │  │  私钥 B     │  │  私钥 C     │                       │
│   └──────┬──────┘  └──────┬──────┘  └──────┬──────┘                       │
│          │                │                │                               │
│          │    监听同一事件  │                │                               │
│          │                │                │                               │
│          └────────────────┼────────────────┘                               │
│                           │                                                 │
│                           ▼                                                 │
│                  ┌─────────────────┐                                       │
│                  │  Signature      │                                       │
│                  │  Aggregator     │                                       │
│                  │  (聚合服务)      │                                       │
│                  └────────┬────────┘                                       │
│                           │                                                 │
│                           │ 收集到 M 个签名后                                │
│                           │                                                 │
│                           ▼                                                 │
│                  ┌─────────────────┐                                       │
│                  │  Submit to      │                                       │
│                  │  Blockchain     │                                       │
│                  └─────────────────┘                                       │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 4.2 MVP 阶段 (1/1)

```
MVP 配置:
├── requiredSignatures = 1
├── totalRelayers = 1
├── 单节点运行
└── 直接调用 mint() 或 mintWithSignatures([sig])

代码逻辑:
if (requiredSignatures === 1) {
  // 直接调用简化版 mint
  await usdr.mint(to, amount);
} else {
  // 多签流程
  const sig = await wallet.signMessage(messageHash);
  await aggregator.submitSignature(taskId, sig);
}
```

### 4.3 生产环境 (2/3 或 3/5)

```
生产配置:
├── requiredSignatures = 2 (或 3)
├── totalRelayers = 3 (或 5)
├── 多节点分布式运行
├── 签名聚合服务
└── 调用 mintWithSignatures([sig1, sig2, ...])

安全性:
├── 单个私钥泄露不会造成损失
├── 需要攻破多个节点才能作恶
└── 节点可分布在不同地理位置
```

## 5. 签名聚合服务设计

### 5.1 数据模型

```typescript
// 签名任务
interface SignatureTask {
  id: string;                    // 任务 ID
  type: 'mint' | 'withdraw';
  targetChain: 'rmc' | 'arbitrum';

  // 交易参数
  to: string;
  amount: bigint;
  sourceChain: string;
  sourceTxHash: string;
  sourceNonce: bigint;

  // 签名收集
  requiredSignatures: number;
  signatures: Map<string, string>;  // signer -> signature
  status: 'pending' | 'ready' | 'submitted' | 'completed';

  // 时间戳
  createdAt: Date;
  submittedAt?: Date;
  completedAt?: Date;
}
```

### 5.2 聚合器流程

```typescript
// src/core/aggregator/signature-aggregator.ts

class SignatureAggregator {
  private tasks: Map<string, SignatureTask> = new Map();
  private requiredSignatures: number;

  constructor(requiredSignatures: number) {
    this.requiredSignatures = requiredSignatures;
  }

  /**
   * 提交签名
   */
  async submitSignature(taskId: string, signer: string, signature: string) {
    let task = this.tasks.get(taskId);

    if (!task) {
      // 创建新任务 (第一个签名到达)
      task = await this.createTask(taskId);
    }

    // 验证签名
    const isValid = await this.verifySignature(task, signer, signature);
    if (!isValid) {
      throw new Error('Invalid signature');
    }

    // 添加签名
    task.signatures.set(signer, signature);

    // 检查是否收集够了
    if (task.signatures.size >= this.requiredSignatures) {
      task.status = 'ready';
      await this.submitToBlockchain(task);
    }
  }

  /**
   * 提交到区块链
   */
  private async submitToBlockchain(task: SignatureTask) {
    const signatures = Array.from(task.signatures.values());

    if (task.type === 'mint') {
      await usdrContract.mintWithSignatures(
        task.to,
        task.amount,
        task.sourceChain,
        task.sourceTxHash,
        task.sourceNonce,
        signatures
      );
    } else {
      await vaultContract.withdrawWithSignatures(
        task.to,
        task.amount,
        task.sourceChain,
        task.sourceTxHash,
        task.sourceNonce,
        signatures
      );
    }

    task.status = 'completed';
    task.completedAt = new Date();
  }
}
```

### 5.3 Relayer 节点流程

```typescript
// src/core/processor/deposit-processor.ts

class DepositProcessor {
  private wallet: ethers.Wallet;
  private aggregatorUrl: string;

  async processDeposit(task: DepositTask) {
    // 1. 构造消息
    const messageHash = ethers.solidityPackedKeccak256(
      ['uint256', 'address', 'address', 'uint256', 'bytes32', 'bytes32', 'uint256'],
      [
        RMC_CHAIN_ID,
        USDR_ADDRESS,
        task.user,
        task.amount,
        ethers.id('arbitrum'),
        task.sourceTxHash,
        task.nonce
      ]
    );

    // 2. 签名
    const signature = await this.wallet.signMessage(
      ethers.getBytes(messageHash)
    );

    // 3. 提交到聚合器
    await fetch(`${this.aggregatorUrl}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        taskId: task.id,
        signer: this.wallet.address,
        signature,
      }),
    });
  }
}
```

## 6. 配置示例

### 6.1 MVP 配置

```bash
# .env (MVP - 1/1)
REQUIRED_SIGNATURES=1
TOTAL_RELAYERS=1
RELAYER_PRIVATE_KEY=0x...

# 无需聚合服务，直接调用合约
AGGREGATOR_ENABLED=false
```

### 6.2 生产配置

```bash
# .env.node1 (生产 - 2/3)
REQUIRED_SIGNATURES=2
TOTAL_RELAYERS=3
RELAYER_PRIVATE_KEY=0x...node1_key
AGGREGATOR_URL=https://aggregator.rmc.network

# .env.node2
RELAYER_PRIVATE_KEY=0x...node2_key
AGGREGATOR_URL=https://aggregator.rmc.network

# .env.node3
RELAYER_PRIVATE_KEY=0x...node3_key
AGGREGATOR_URL=https://aggregator.rmc.network
```

## 7. 升级路径

```
Phase 1: MVP (1/1)
├── 部署合约，requiredSignatures = 1
├── 单 Relayer 节点
├── 快速验证业务流程
└── 低风险运营

Phase 2: 测试多签 (2/3)
├── 调用 updateRelayerConfig(2, 3)
├── 添加 2 个新 Relayer 地址
├── 部署 3 个 Relayer 节点
├── 部署聚合服务
└── 测试多签流程

Phase 3: 正式生产 (3/5)
├── 调用 updateRelayerConfig(3, 5)
├── 添加更多 Relayer
├── 节点分布在不同机房/地区
└── 完善监控告警
```

## 8. 安全考虑

### 8.1 私钥管理

```
MVP:
├── 环境变量存储
└── 服务器访问控制

生产:
├── 每个节点使用不同私钥
├── 私钥存储在 KMS (AWS/GCP/Azure)
├── 节点运行在可信执行环境 (TEE)
└── 定期轮换私钥
```

### 8.2 聚合服务安全

```
聚合服务只负责:
├── 收集签名
├── 验证签名格式
└── 提交到链上

聚合服务不能:
├── 伪造签名
├── 修改交易参数
└── 单独执行 mint/withdraw

即使聚合服务被攻破，也无法造成资金损失
```

### 8.3 防止合谋

```
措施:
├── Relayer 节点运营者分散
├── 不同节点使用不同云服务商
├── 定期审计 Relayer 行为
└── 异常检测和告警
```
