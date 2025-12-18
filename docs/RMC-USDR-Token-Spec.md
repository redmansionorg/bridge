# USDR 代币规格说明

## 1. 概述

USDR 是 RMC 链上的稳定币，与 Arbitrum 上的 USDC 1:1 锚定。为了支持 x402 支付协议和未来的 ERC-8004 AI Agent 生态，USDR 必须实现与 USDC 相同的关键特性。

## 2. 必须支持的标准

### 2.1 标准列表

| 标准 | 重要性 | 用途 |
|------|--------|------|
| **ERC-20** | 必须 | 基础代币标准 |
| **ERC-2612 (Permit)** | 必须 | 链下签名授权 approve |
| **ERC-3009** | 必须 | transferWithAuthorization，x402 核心依赖 |
| **EIP-712** | 必须 | 类型化数据签名，ERC-2612 和 ERC-3009 的基础 |

### 2.2 为什么需要 ERC-3009

```
x402 支付流程:
┌─────────────────────────────────────────────────────────────────────┐
│                                                                     │
│   1. Client ──────────────► Server                                  │
│      GET /api/resource                                              │
│                                                                     │
│   2. Server ──────────────► Client                                  │
│      HTTP 402 Payment Required                                      │
│      {                                                              │
│        "paymentRequirements": [{                                    │
│          "payTo": "0x...",                                          │
│          "amount": "1000000",  // 1 USDR                            │
│          "token": "0x...",     // USDR 地址                          │
│          "chainId": 1234       // RMC Chain ID                       │
│        }]                                                           │
│      }                                                              │
│                                                                     │
│   3. Client 创建 ERC-3009 签名                                       │
│      ├── from: 客户端地址                                            │
│      ├── to: 服务端收款地址                                          │
│      ├── value: 1000000                                             │
│      ├── validAfter: 当前时间                                        │
│      ├── validBefore: 当前时间 + 5分钟                               │
│      └── nonce: 随机 32 字节                                        │
│                                                                     │
│   4. Client ──────────────► Server                                  │
│      GET /api/resource                                              │
│      X-PAYMENT: { 签名数据 }                                         │
│                                                                     │
│   5. Server 调用 USDR.receiveWithAuthorization()                     │
│      └── 验证签名，执行转账                                          │
│                                                                     │
│   6. Server ──────────────► Client                                  │
│      HTTP 200 OK                                                    │
│      { 资源内容 }                                                    │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘

关键点:
├── 客户端无需提前 approve
├── 一次签名完成支付
├── 服务端使用 receiveWithAuthorization 防止抢先交易
└── 非常适合 AI Agent 自主支付场景
```

### 2.3 ERC-8004 场景支持

[ERC-8004: Trustless Agents](https://eips.ethereum.org/EIPS/eip-8004) 定义了 AI Agent 的链上信任层：

```
AI Agent 支付场景:
┌─────────────────────────────────────────────────────────────────────┐
│                                                                     │
│   Agent A (服务消费者)          Agent B (服务提供者)                  │
│   ┌─────────────────┐          ┌─────────────────┐                 │
│   │ Identity: NFT   │          │ Identity: NFT   │                 │
│   │ Reputation: 4.8 │          │ Reputation: 4.9 │                 │
│   │ USDR Balance    │──────────│ API Service     │                 │
│   └─────────────────┘   x402   └─────────────────┘                 │
│                        Payment                                      │
│                                                                     │
│   流程:                                                             │
│   1. Agent A 发现 Agent B 的服务 (via A2A Protocol)                  │
│   2. Agent B 返回 402 + 支付要求                                    │
│   3. Agent A 使用 ERC-3009 签名授权支付                              │
│   4. Agent B 调用 receiveWithAuthorization 收款                     │
│   5. Agent B 提供服务                                               │
│   6. 双方互相评价 (Reputation Registry)                              │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 3. USDR 合约接口

### 3.1 完整接口定义

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title USDR
 * @notice RMC 生态稳定币，与 USDC 1:1 锚定
 * @dev 实现 ERC-20, ERC-2612 (Permit), ERC-3009 (Transfer With Authorization)
 */
interface IUSDR {
    // ==================== ERC-20 基础 ====================

    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);  // 返回 6
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);

    // ==================== ERC-2612 Permit ====================

    /**
     * @notice 通过签名授权 spender 使用 owner 的代币
     * @param owner 代币持有者
     * @param spender 被授权者
     * @param value 授权金额
     * @param deadline 签名过期时间
     * @param v 签名 v
     * @param r 签名 r
     * @param s 签名 s
     */
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function nonces(address owner) external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);

    // ==================== ERC-3009 Transfer With Authorization ====================

    /**
     * @notice 通过签名授权执行转账（任何人可提交）
     * @dev 用于一般的元交易场景
     * @param from 发送者
     * @param to 接收者
     * @param value 金额
     * @param validAfter 签名生效时间
     * @param validBefore 签名过期时间
     * @param nonce 随机 nonce（32 字节，非顺序）
     * @param v 签名 v
     * @param r 签名 r
     * @param s 签名 s
     */
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    /**
     * @notice 通过签名授权接收转账（只有 to 可提交）
     * @dev 用于 x402 等需要防止抢先交易的场景
     *      要求 msg.sender == to，防止第三方抢先执行
     * @param from 发送者
     * @param to 接收者（必须是调用者）
     * @param value 金额
     * @param validAfter 签名生效时间
     * @param validBefore 签名过期时间
     * @param nonce 随机 nonce
     * @param v 签名 v
     * @param r 签名 r
     * @param s 签名 s
     */
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    /**
     * @notice 取消授权
     * @param authorizer 授权者
     * @param nonce 要取消的 nonce
     * @param v 签名 v
     * @param r 签名 r
     * @param s 签名 s
     */
    function cancelAuthorization(
        address authorizer,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    /**
     * @notice 查询 nonce 是否已使用
     * @param authorizer 授权者地址
     * @param nonce nonce 值
     * @return 是否已使用
     */
    function authorizationState(address authorizer, bytes32 nonce)
        external
        view
        returns (bool);

    // ==================== 管理功能 ====================

    /**
     * @notice 铸造代币（仅 MINTER_ROLE）
     */
    function mint(address to, uint256 amount) external;

    /**
     * @notice 销毁代币（用户主动销毁，用于提款）
     */
    function burn(uint256 amount) external;

    /**
     * @notice 暂停所有转账（仅 PAUSER_ROLE）
     */
    function pause() external;

    /**
     * @notice 恢复转账（仅 PAUSER_ROLE）
     */
    function unpause() external;

    // ==================== 事件 ====================

    // ERC-3009 事件
    event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce);
    event AuthorizationCanceled(address indexed authorizer, bytes32 indexed nonce);
}
```

### 3.2 EIP-712 域分隔符

```solidity
// EIP-712 Domain
bytes32 public constant DOMAIN_TYPEHASH = keccak256(
    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
);

// ERC-3009 Type Hashes
bytes32 public constant TRANSFER_WITH_AUTHORIZATION_TYPEHASH = keccak256(
    "TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
);

bytes32 public constant RECEIVE_WITH_AUTHORIZATION_TYPEHASH = keccak256(
    "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
);

bytes32 public constant CANCEL_AUTHORIZATION_TYPEHASH = keccak256(
    "CancelAuthorization(address authorizer,bytes32 nonce)"
);
```

---

## 4. 参考实现

### 4.1 Circle USDC 源码

官方 USDC v2.2 实现是最佳参考：

- GitHub: [circlefin/stablecoin-evm](https://github.com/circlefin/stablecoin-evm)
- 文件: `contracts/v2/FiatTokenV2_2.sol`

### 4.2 OpenZeppelin 组合

如果不直接复制 USDC，可以组合 OpenZeppelin：

```solidity
// 基础组合
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";  // ERC-2612
import "@openzeppelin/contracts/access/AccessControl.sol";

// ERC-3009 需要自己实现，OpenZeppelin 未提供
// 可参考: https://github.com/circlefin/stablecoin-evm/blob/master/contracts/v2/EIP3009.sol
```

### 4.3 社区实现

- [brtvcl/eip-3009-transferWithAuthorization-example](https://github.com/brtvcl/eip-3009-transferWithAuthorization-example)

---

## 5. 与 USDC 的差异

### 5.1 可以省略的功能

| USDC 功能 | USDR 是否需要 | 说明 |
|-----------|--------------|------|
| Blacklist | ❌ 不需要 | USDC 合规需要，RMC 生态不需要 |
| Upgradeability | ⚠️ 可选 | 如需要可添加 UUPS 代理 |
| Rescuable | ⚠️ 可选 | 紧急救援误转代币 |
| Master Minter | ❌ 不需要 | 简化为 MINTER_ROLE |

### 5.2 必须保持的功能

| 功能 | 说明 |
|------|------|
| 6 decimals | 与 USDC 一致 |
| ERC-2612 Permit | 链下授权 approve |
| ERC-3009 | x402 核心依赖 |
| Pausable | 紧急暂停 |
| Access Control | 权限管理 |

---

## 6. x402 集成指南

### 6.1 服务端实现（收款方）

```typescript
// x402 服务端示例

import { ethers } from 'ethers';

// 返回 402 响应
app.get('/api/resource', async (req, res) => {
  // 检查是否已支付
  const payment = req.headers['x-payment'];

  if (!payment) {
    return res.status(402).json({
      paymentRequirements: [{
        payTo: MERCHANT_ADDRESS,
        amount: '1000000',  // 1 USDR (6 decimals)
        token: USDR_ADDRESS,
        chainId: RMC_CHAIN_ID,
        validityWindow: 300,  // 5 分钟有效
      }]
    });
  }

  // 验证并执行支付
  try {
    const paymentData = JSON.parse(payment);

    // 调用 receiveWithAuthorization
    const tx = await usdrContract.receiveWithAuthorization(
      paymentData.from,
      MERCHANT_ADDRESS,  // to 必须是调用者
      paymentData.value,
      paymentData.validAfter,
      paymentData.validBefore,
      paymentData.nonce,
      paymentData.v,
      paymentData.r,
      paymentData.s
    );

    await tx.wait();

    // 返回资源
    return res.json({ data: 'protected resource' });

  } catch (error) {
    return res.status(402).json({ error: 'Payment failed' });
  }
});
```

### 6.2 客户端实现（付款方）

```typescript
// x402 客户端示例

import { ethers } from 'ethers';

async function payWithX402(url: string, wallet: ethers.Wallet) {
  // 1. 请求资源，获取支付要求
  const response = await fetch(url);

  if (response.status !== 402) {
    return response.json();
  }

  const { paymentRequirements } = await response.json();
  const req = paymentRequirements[0];

  // 2. 创建 ERC-3009 签名
  const nonce = ethers.hexlify(ethers.randomBytes(32));
  const validAfter = Math.floor(Date.now() / 1000);
  const validBefore = validAfter + 300;  // 5 分钟有效

  const domain = {
    name: 'USDR',
    version: '1',
    chainId: req.chainId,
    verifyingContract: req.token,
  };

  const types = {
    TransferWithAuthorization: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'validAfter', type: 'uint256' },
      { name: 'validBefore', type: 'uint256' },
      { name: 'nonce', type: 'bytes32' },
    ],
  };

  const value = {
    from: wallet.address,
    to: req.payTo,
    value: req.amount,
    validAfter,
    validBefore,
    nonce,
  };

  const signature = await wallet.signTypedData(domain, types, value);
  const { v, r, s } = ethers.Signature.from(signature);

  // 3. 带着支付信息重新请求
  const paymentPayload = {
    from: wallet.address,
    to: req.payTo,
    value: req.amount,
    validAfter,
    validBefore,
    nonce,
    v, r, s,
  };

  return fetch(url, {
    headers: {
      'X-PAYMENT': JSON.stringify(paymentPayload),
    },
  }).then(r => r.json());
}
```

---

## 7. 安全注意事项

### 7.1 receiveWithAuthorization vs transferWithAuthorization

```
⚠️ 重要：x402 场景必须使用 receiveWithAuthorization

原因：
┌─────────────────────────────────────────────────────────────────────┐
│  transferWithAuthorization 的风险:                                   │
│                                                                     │
│  1. 客户端签署转账授权                                               │
│  2. 客户端发送请求到服务端                                           │
│  3. 攻击者监听交易池，提取签名                                       │
│  4. 攻击者抢先调用 transferWithAuthorization                         │
│  5. 资金转到正确地址，但服务端不知道                                  │
│  6. 客户端未能获得服务                                               │
│                                                                     │
│  receiveWithAuthorization 的保护:                                    │
│                                                                     │
│  require(msg.sender == to, "Caller must be payee");                 │
│  └── 只有收款人才能提交，攻击者无法抢先                               │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

### 7.2 Nonce 管理

```solidity
// ERC-3009 使用随机 nonce（而非顺序 nonce）
// 好处：
// - 多个授权可以并行使用
// - 不需要担心 nonce 顺序
// - 更适合元交易场景

mapping(address => mapping(bytes32 => bool)) private _authorizationStates;

function authorizationState(address authorizer, bytes32 nonce)
    external
    view
    returns (bool)
{
    return _authorizationStates[authorizer][nonce];
}
```

---

## 8. 测试清单

### 8.1 基础功能测试

- [ ] ERC-20 标准测试 (transfer, approve, transferFrom)
- [ ] decimals 返回 6
- [ ] mint 权限控制
- [ ] burn 功能
- [ ] pause/unpause 功能

### 8.2 ERC-2612 Permit 测试

- [ ] permit 签名验证
- [ ] permit 后 allowance 正确
- [ ] nonce 递增
- [ ] deadline 过期拒绝
- [ ] 错误签名拒绝

### 8.3 ERC-3009 测试

- [ ] transferWithAuthorization 正常执行
- [ ] receiveWithAuthorization 正常执行
- [ ] receiveWithAuthorization 拒绝非收款人调用
- [ ] validAfter 检查
- [ ] validBefore 检查
- [ ] nonce 不可重用
- [ ] cancelAuthorization 功能
- [ ] 错误签名拒绝

### 8.4 x402 集成测试

- [ ] 模拟 x402 完整流程
- [ ] 多次支付同一服务
- [ ] 并发支付测试
- [ ] 签名过期测试

---

## 9. 相关资源

### 9.1 标准文档

- [ERC-20: Token Standard](https://eips.ethereum.org/EIPS/eip-20)
- [ERC-2612: Permit](https://eips.ethereum.org/EIPS/eip-2612)
- [ERC-3009: Transfer With Authorization](https://eips.ethereum.org/EIPS/eip-3009)
- [EIP-712: Typed Structured Data Hashing](https://eips.ethereum.org/EIPS/eip-712)
- [ERC-8004: Trustless Agents](https://eips.ethereum.org/EIPS/eip-8004)

### 9.2 x402 协议

- [x402.org](https://www.x402.org/)
- [Coinbase x402 Documentation](https://docs.cdp.coinbase.com/x402/welcome)
- [GitHub: coinbase/x402](https://github.com/coinbase/x402)

### 9.3 参考实现

- [Circle USDC](https://github.com/circlefin/stablecoin-evm)
- [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts)
