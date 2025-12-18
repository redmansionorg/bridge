# RMC Relayer 架构设计

## 1. 概述

### 1.1 什么是 Relayer

Relayer 是连接 Arbitrum 和 RMC 两条链的 **中心化中继服务**，负责监听源链事件并在目标链上执行相应操作。

```
┌─────────────────┐                         ┌─────────────────┐
│    Arbitrum     │                         │      RMC        │
│                 │                         │                 │
│  ArbUsdcVault   │                         │      USDR       │
│   Deposited ────┼──────► Relayer ────────►├──── mint()      │
│                 │         监听              │                 │
│   withdraw() ◄──┼──────◄ Relayer ◄────────┼──── Burned      │
│                 │         执行              │                 │
└─────────────────┘                         └─────────────────┘
```

### 1.2 核心职责

| 职责 | 说明 |
|------|------|
| 事件监听 | 监听两条链上的跨链相关事件 |
| 交易执行 | 在目标链上执行 mint/withdraw |
| 状态管理 | 记录处理状态，防止重复处理 |
| 确认等待 | 等待足够区块确认后再执行 |
| 错误处理 | 失败重试、告警通知 |
| API 服务 | 提供状态查询接口给前端 |

### 1.3 MVP 阶段特点

- 单实例运行（非高可用）
- 手动监控和恢复
- 基础告警通知
- 后期可升级为多实例 + 分布式锁

---

## 2. 技术选型

### 2.1 推荐技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| **Node.js** | 20 LTS | 运行时 |
| **TypeScript** | 5.x | 类型安全 |
| **ethers.js** | 6.x | 区块链交互 |
| **Prisma** | 5.x | 数据库 ORM |
| **PostgreSQL** | 15+ | 持久化存储 |
| **Fastify** | 4.x | API 服务 |
| **Pino** | 8.x | 日志 |
| **node-cron** | 3.x | 定时任务 |

### 2.2 为什么选择这些技术

```
Node.js + TypeScript
├── 与前端技术栈统一，降低维护成本
├── ethers.js 生态成熟
└── 异步 I/O 适合事件监听

PostgreSQL + Prisma
├── 事务支持，保证数据一致性
├── Prisma 类型安全，开发效率高
└── 便于查询和统计

Fastify
├── 性能优秀
├── TypeScript 友好
└── 插件生态丰富
```

### 2.3 替代方案对比

| 方案 | 优点 | 缺点 |
|------|------|------|
| Node.js | 生态好，与前端统一 | 单线程 |
| Go | 性能高，并发好 | 团队需要学习 |
| Python | 快速开发 | 类型不够严格 |
| Rust | 极高性能 | 开发成本高 |

**结论**: MVP 阶段选择 Node.js，后期如有性能瓶颈可考虑 Go 重写核心模块。

---

## 3. 系统架构

### 3.1 整体架构

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Relayer Service                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐  │
│   │                         Core Modules                                 │  │
│   │                                                                     │  │
│   │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                │  │
│   │  │  Listener   │  │  Processor  │  │  Executor   │                │  │
│   │  │  (监听器)   │  │  (处理器)   │  │  (执行器)   │                │  │
│   │  │             │  │             │  │             │                │  │
│   │  │ - Arbitrum  │  │ - 确认检查  │  │ - mint()    │                │  │
│   │  │ - RMC       │  │ - 状态更新  │  │ - withdraw()│                │  │
│   │  │ - 事件解析  │  │ - 队列管理  │  │ - 重试逻辑  │                │  │
│   │  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘                │  │
│   │         │                │                │                        │  │
│   │         └────────────────┼────────────────┘                        │  │
│   │                          │                                          │  │
│   │                          ▼                                          │  │
│   │                   ┌─────────────┐                                  │  │
│   │                   │   Queue     │                                  │  │
│   │                   │  (任务队列) │                                  │  │
│   │                   └──────┬──────┘                                  │  │
│   │                          │                                          │  │
│   └──────────────────────────┼──────────────────────────────────────────┘  │
│                              │                                              │
│   ┌──────────────────────────┼──────────────────────────────────────────┐  │
│   │                          ▼              Infrastructure              │  │
│   │                                                                     │  │
│   │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                │  │
│   │  │  Database   │  │   Logger    │  │   Metrics   │                │  │
│   │  │ (PostgreSQL)│  │   (Pino)    │  │(Prometheus) │                │  │
│   │  └─────────────┘  └─────────────┘  └─────────────┘                │  │
│   │                                                                     │  │
│   │  ┌─────────────┐  ┌─────────────┐                                 │  │
│   │  │   Alerter   │  │  API Server │                                 │  │
│   │  │ (Telegram)  │  │  (Fastify)  │                                 │  │
│   │  └─────────────┘  └─────────────┘                                 │  │
│   │                                                                     │  │
│   └─────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 模块职责

#### Listener (监听器)

```
职责:
├── 连接 Arbitrum 和 RMC 的 WebSocket RPC
├── 订阅合约事件
├── 解析事件数据
├── 写入待处理队列
└── 处理断线重连

监听的事件:
├── Arbitrum: ArbUsdcVault.Deposited
├── Arbitrum: ArbUsdcVault.DepositProcessed (可选，用于确认)
└── RMC: USDR.Burned
```

#### Processor (处理器)

```
职责:
├── 从队列读取待处理任务
├── 检查区块确认数
├── 验证任务有效性
├── 更新任务状态
└── 触发执行器

状态流转:
PENDING → CONFIRMING → READY → EXECUTING → COMPLETED
                                    ↓
                                 FAILED → RETRY
```

#### Executor (执行器)

```
职责:
├── 构造交易
├── 估算 Gas
├── 签名发送
├── 等待确认
├── 更新状态
└── 失败重试

安全措施:
├── 每日/单次限额检查
├── Gas Price 上限
└── Nonce 管理
```

### 3.3 数据流

```
Deposit 流程 (Arbitrum → RMC):

用户调用 Vault.deposit()
         │
         ▼
┌─────────────────┐
│ 1. Deposited    │  Arbitrum 事件
│    事件触发     │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 2. Listener     │  写入数据库
│    捕获事件     │  状态: PENDING
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 3. Processor    │  等待 64 个区块
│    确认检查     │  状态: CONFIRMING → READY
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 4. Executor     │  调用 USDR.mint()
│    执行 mint    │  状态: EXECUTING
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 5. 交易确认     │  更新状态
│                 │  状态: COMPLETED
└─────────────────┘
```

---

## 4. 项目结构

```
rmc-relayer/
├── src/
│   ├── index.ts                    # 入口文件
│   ├── app.ts                      # 应用初始化
│   │
│   ├── config/                     # 配置
│   │   ├── index.ts                # 配置加载
│   │   ├── chains.ts               # 链配置
│   │   ├── contracts.ts            # 合约配置
│   │   └── env.ts                  # 环境变量验证
│   │
│   ├── core/                       # 核心模块
│   │   ├── listener/               # 事件监听
│   │   │   ├── index.ts
│   │   │   ├── arbitrum-listener.ts
│   │   │   ├── rmc-listener.ts
│   │   │   └── event-parser.ts
│   │   │
│   │   ├── processor/              # 任务处理
│   │   │   ├── index.ts
│   │   │   ├── deposit-processor.ts
│   │   │   ├── withdraw-processor.ts
│   │   │   └── confirmation-checker.ts
│   │   │
│   │   ├── executor/               # 交易执行
│   │   │   ├── index.ts
│   │   │   ├── mint-executor.ts
│   │   │   ├── withdraw-executor.ts
│   │   │   ├── gas-estimator.ts
│   │   │   └── nonce-manager.ts
│   │   │
│   │   └── queue/                  # 任务队列
│   │       ├── index.ts
│   │       └── task-queue.ts
│   │
│   ├── services/                   # 业务服务
│   │   ├── bridge-service.ts       # 跨链业务逻辑
│   │   ├── wallet-service.ts       # 钱包管理
│   │   └── limit-service.ts        # 限额管理
│   │
│   ├── api/                        # API 服务
│   │   ├── server.ts               # Fastify 服务器
│   │   ├── routes/
│   │   │   ├── health.ts           # 健康检查
│   │   │   ├── status.ts           # 状态查询
│   │   │   └── admin.ts            # 管理接口
│   │   └── middleware/
│   │       └── auth.ts             # 认证中间件
│   │
│   ├── db/                         # 数据库
│   │   ├── prisma/
│   │   │   ├── schema.prisma       # 数据模型
│   │   │   └── migrations/         # 迁移文件
│   │   ├── client.ts               # Prisma 客户端
│   │   └── repositories/           # 数据访问层
│   │       ├── deposit-repository.ts
│   │       ├── withdrawal-repository.ts
│   │       └── stats-repository.ts
│   │
│   ├── blockchain/                 # 区块链交互
│   │   ├── providers.ts            # RPC Provider 管理
│   │   ├── contracts/              # 合约交互
│   │   │   ├── arb-usdc-vault.ts
│   │   │   └── usdr.ts
│   │   └── abis/                   # ABI 文件
│   │       ├── ArbUsdcVault.json
│   │       └── USDR.json
│   │
│   ├── monitoring/                 # 监控告警
│   │   ├── logger.ts               # 日志
│   │   ├── metrics.ts              # 指标收集
│   │   └── alerter.ts              # 告警通知
│   │
│   ├── jobs/                       # 定时任务
│   │   ├── index.ts
│   │   ├── health-check.ts         # 健康检查
│   │   ├── stuck-task-detector.ts  # 卡住任务检测
│   │   └── stats-aggregator.ts     # 统计聚合
│   │
│   ├── utils/                      # 工具函数
│   │   ├── retry.ts                # 重试逻辑
│   │   ├── sleep.ts
│   │   └── format.ts
│   │
│   └── types/                      # 类型定义
│       ├── events.ts               # 事件类型
│       ├── tasks.ts                # 任务类型
│       └── api.ts                  # API 类型
│
├── scripts/                        # 运维脚本
│   ├── start.sh                    # 启动脚本
│   ├── stop.sh                     # 停止脚本
│   └── manual-process.ts           # 手动处理脚本
│
├── tests/                          # 测试
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml
│
├── .env.example
├── .env
├── package.json
├── tsconfig.json
├── prisma/
│   └── schema.prisma
└── README.md
```

---

## 5. 数据模型

### 5.1 Prisma Schema

```prisma
// prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// 跨链存款任务 (Arbitrum → RMC)
model DepositTask {
  id              String          @id @default(uuid())

  // 源链信息 (Arbitrum)
  sourceTxHash    String          @unique
  sourceBlock     BigInt
  sourceTimestamp DateTime
  nonce           BigInt          @unique

  // 用户和金额
  user            String
  amount          BigInt          // USDC 金额 (6 decimals)

  // 目标链信息 (RMC)
  targetTxHash    String?
  targetBlock     BigInt?
  targetTimestamp DateTime?

  // 状态
  status          TaskStatus      @default(PENDING)
  confirmations   Int             @default(0)
  retryCount      Int             @default(0)
  lastError       String?

  // 时间戳
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt
  processedAt     DateTime?
  completedAt     DateTime?

  @@index([status])
  @@index([user])
  @@index([createdAt])
}

// 跨链提款任务 (RMC → Arbitrum)
model WithdrawalTask {
  id              String          @id @default(uuid())

  // 源链信息 (RMC)
  sourceTxHash    String          @unique
  sourceBlock     BigInt
  sourceTimestamp DateTime
  nonce           BigInt          @unique

  // 用户和金额
  user            String
  amount          BigInt          // USDR 金额 (6 decimals)

  // 目标链信息 (Arbitrum)
  targetTxHash    String?
  targetBlock     BigInt?
  targetTimestamp DateTime?

  // 状态
  status          TaskStatus      @default(PENDING)
  confirmations   Int             @default(0)
  retryCount      Int             @default(0)
  lastError       String?

  // 时间戳
  createdAt       DateTime        @default(now())
  updatedAt       DateTime        @updatedAt
  processedAt     DateTime?
  completedAt     DateTime?

  @@index([status])
  @@index([user])
  @@index([createdAt])
}

// 任务状态枚举
enum TaskStatus {
  PENDING       // 待处理，刚监听到
  CONFIRMING    // 等待区块确认
  READY         // 确认完成，等待执行
  EXECUTING     // 正在执行
  COMPLETED     // 已完成
  FAILED        // 失败
}

// 已处理的 Nonce (防重放)
model ProcessedNonce {
  id        String   @id @default(uuid())
  chain     String   // "arbitrum" | "rmc"
  nonce     BigInt
  txHash    String
  createdAt DateTime @default(now())

  @@unique([chain, nonce])
}

// 每日统计
model DailyStats {
  id              String   @id @default(uuid())
  date            DateTime @db.Date

  // Deposit 统计
  depositCount    Int      @default(0)
  depositAmount   BigInt   @default(0)

  // Withdrawal 统计
  withdrawCount   Int      @default(0)
  withdrawAmount  BigInt   @default(0)

  // 失败统计
  failedCount     Int      @default(0)

  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@unique([date])
}

// 限额配置
model LimitConfig {
  id              String   @id @default(uuid())
  key             String   @unique  // "daily_limit", "single_limit"
  value           BigInt
  updatedAt       DateTime @updatedAt
}

// 系统配置
model SystemConfig {
  id        String   @id @default(uuid())
  key       String   @unique
  value     String
  updatedAt DateTime @updatedAt
}
```

### 5.2 状态流转图

```
                    ┌──────────────────────────────────────────────┐
                    │                                              │
                    ▼                                              │
┌─────────┐    ┌───────────┐    ┌─────────┐    ┌───────────┐    ┌──────────┐
│ PENDING │───►│CONFIRMING │───►│  READY  │───►│ EXECUTING │───►│COMPLETED │
└─────────┘    └───────────┘    └─────────┘    └─────────────┘    └──────────┘
    │              │                │              │
    │              │                │              │
    │              ▼                ▼              ▼
    │         ┌─────────────────────────────────────┐
    └────────►│              FAILED                 │
              │  (retryCount < maxRetry 时自动重试)  │
              └─────────────────────────────────────┘
```

---

## 6. 核心代码示例

### 6.1 事件监听器

```typescript
// src/core/listener/arbitrum-listener.ts

import { ethers } from 'ethers';
import { config } from '@/config';
import { logger } from '@/monitoring/logger';
import { depositRepository } from '@/db/repositories/deposit-repository';
import ArbUsdcVaultABI from '@/blockchain/abis/ArbUsdcVault.json';

export class ArbitrumListener {
  private provider: ethers.WebSocketProvider;
  private contract: ethers.Contract;
  private isRunning = false;

  constructor() {
    this.provider = new ethers.WebSocketProvider(config.arbitrum.wsRpcUrl);
    this.contract = new ethers.Contract(
      config.contracts.arbUsdcVault,
      ArbUsdcVaultABI,
      this.provider
    );
  }

  async start() {
    if (this.isRunning) return;
    this.isRunning = true;

    logger.info('Starting Arbitrum listener...');

    // 监听 Deposited 事件
    this.contract.on('Deposited', async (user, amount, nonce, timestamp, event) => {
      try {
        await this.handleDeposited(user, amount, nonce, timestamp, event);
      } catch (error) {
        logger.error({ error, nonce }, 'Error handling Deposited event');
      }
    });

    // 处理断线重连
    this.provider.on('error', (error) => {
      logger.error({ error }, 'Arbitrum WebSocket error');
      this.reconnect();
    });

    logger.info('Arbitrum listener started');
  }

  private async handleDeposited(
    user: string,
    amount: bigint,
    nonce: bigint,
    timestamp: bigint,
    event: ethers.Log
  ) {
    const txHash = event.transactionHash;
    const block = await event.getBlock();

    logger.info({
      user,
      amount: amount.toString(),
      nonce: nonce.toString(),
      txHash,
    }, 'Deposited event received');

    // 检查是否已处理
    const exists = await depositRepository.findByNonce(nonce);
    if (exists) {
      logger.warn({ nonce: nonce.toString() }, 'Deposit already exists, skipping');
      return;
    }

    // 创建任务
    await depositRepository.create({
      sourceTxHash: txHash,
      sourceBlock: BigInt(block.number),
      sourceTimestamp: new Date(Number(timestamp) * 1000),
      nonce,
      user,
      amount,
      status: 'PENDING',
    });

    logger.info({ nonce: nonce.toString() }, 'Deposit task created');
  }

  private async reconnect() {
    logger.info('Reconnecting to Arbitrum...');
    await this.stop();
    await new Promise((r) => setTimeout(r, 5000)); // 等待 5 秒
    await this.start();
  }

  async stop() {
    this.isRunning = false;
    this.contract.removeAllListeners();
    await this.provider.destroy();
    logger.info('Arbitrum listener stopped');
  }
}
```

### 6.2 任务处理器

```typescript
// src/core/processor/deposit-processor.ts

import { ethers } from 'ethers';
import { config } from '@/config';
import { logger } from '@/monitoring/logger';
import { depositRepository } from '@/db/repositories/deposit-repository';
import { mintExecutor } from '@/core/executor/mint-executor';
import { alerter } from '@/monitoring/alerter';

const REQUIRED_CONFIRMATIONS = 64;  // Arbitrum 建议确认数
const PROCESS_INTERVAL = 10000;     // 10 秒处理一次

export class DepositProcessor {
  private isRunning = false;
  private provider: ethers.JsonRpcProvider;

  constructor() {
    this.provider = new ethers.JsonRpcProvider(config.arbitrum.rpcUrl);
  }

  async start() {
    if (this.isRunning) return;
    this.isRunning = true;

    logger.info('Starting deposit processor...');
    this.processLoop();
  }

  private async processLoop() {
    while (this.isRunning) {
      try {
        await this.processPendingTasks();
        await this.processReadyTasks();
      } catch (error) {
        logger.error({ error }, 'Error in deposit processor loop');
      }

      await new Promise((r) => setTimeout(r, PROCESS_INTERVAL));
    }
  }

  // 处理 PENDING 和 CONFIRMING 状态的任务
  private async processPendingTasks() {
    const tasks = await depositRepository.findByStatus(['PENDING', 'CONFIRMING']);
    const currentBlock = await this.provider.getBlockNumber();

    for (const task of tasks) {
      const confirmations = currentBlock - Number(task.sourceBlock);

      // 更新确认数
      await depositRepository.update(task.id, {
        confirmations,
        status: confirmations >= REQUIRED_CONFIRMATIONS ? 'READY' : 'CONFIRMING',
      });

      if (confirmations >= REQUIRED_CONFIRMATIONS) {
        logger.info({
          taskId: task.id,
          nonce: task.nonce.toString(),
          confirmations,
        }, 'Task ready for execution');
      }
    }
  }

  // 处理 READY 状态的任务
  private async processReadyTasks() {
    const tasks = await depositRepository.findByStatus(['READY']);

    for (const task of tasks) {
      try {
        // 标记为执行中
        await depositRepository.update(task.id, { status: 'EXECUTING' });

        // 执行 mint
        const result = await mintExecutor.execute(task);

        // 更新为完成
        await depositRepository.update(task.id, {
          status: 'COMPLETED',
          targetTxHash: result.txHash,
          targetBlock: result.blockNumber,
          targetTimestamp: new Date(),
          completedAt: new Date(),
        });

        logger.info({
          taskId: task.id,
          targetTxHash: result.txHash,
        }, 'Deposit task completed');

      } catch (error) {
        const retryCount = task.retryCount + 1;
        const maxRetries = 5;

        if (retryCount >= maxRetries) {
          // 超过最大重试次数，标记失败
          await depositRepository.update(task.id, {
            status: 'FAILED',
            retryCount,
            lastError: error.message,
          });

          // 发送告警
          await alerter.sendAlert({
            level: 'error',
            title: 'Deposit Task Failed',
            message: `Task ${task.id} failed after ${maxRetries} retries`,
            data: { taskId: task.id, error: error.message },
          });

        } else {
          // 重试
          await depositRepository.update(task.id, {
            status: 'READY',  // 重置为 READY，等待下次处理
            retryCount,
            lastError: error.message,
          });

          logger.warn({
            taskId: task.id,
            retryCount,
            error: error.message,
          }, 'Task execution failed, will retry');
        }
      }
    }
  }

  async stop() {
    this.isRunning = false;
    logger.info('Deposit processor stopped');
  }
}
```

### 6.3 交易执行器

```typescript
// src/core/executor/mint-executor.ts

import { ethers } from 'ethers';
import { config } from '@/config';
import { logger } from '@/monitoring/logger';
import { limitService } from '@/services/limit-service';
import { nonceManager } from './nonce-manager';
import USDRABIABI from '@/blockchain/abis/USDR.json';

interface ExecuteResult {
  txHash: string;
  blockNumber: bigint;
}

export class MintExecutor {
  private provider: ethers.JsonRpcProvider;
  private wallet: ethers.Wallet;
  private contract: ethers.Contract;

  constructor() {
    this.provider = new ethers.JsonRpcProvider(config.rmc.rpcUrl);
    this.wallet = new ethers.Wallet(config.relayer.privateKey, this.provider);
    this.contract = new ethers.Contract(
      config.contracts.usdr,
      USDRABIABI,
      this.wallet
    );
  }

  async execute(task: DepositTask): Promise<ExecuteResult> {
    const { user, amount, nonce } = task;

    logger.info({
      user,
      amount: amount.toString(),
      nonce: nonce.toString(),
    }, 'Executing mint...');

    // 1. 检查限额
    await this.checkLimits(amount);

    // 2. 估算 Gas
    const gasEstimate = await this.contract.mint.estimateGas(user, amount);
    const gasLimit = gasEstimate * 120n / 100n;  // 增加 20% buffer

    // 3. 获取 Gas Price
    const feeData = await this.provider.getFeeData();
    const maxGasPrice = ethers.parseUnits(config.relayer.maxGasPriceGwei, 'gwei');

    if (feeData.gasPrice && feeData.gasPrice > maxGasPrice) {
      throw new Error(`Gas price too high: ${ethers.formatUnits(feeData.gasPrice, 'gwei')} gwei`);
    }

    // 4. 获取 Nonce
    const txNonce = await nonceManager.getNextNonce(this.wallet.address);

    // 5. 发送交易
    const tx = await this.contract.mint(user, amount, {
      gasLimit,
      nonce: txNonce,
    });

    logger.info({ txHash: tx.hash }, 'Transaction sent, waiting for confirmation...');

    // 6. 等待确认
    const receipt = await tx.wait(1);  // 等待 1 个区块确认

    if (receipt.status === 0) {
      throw new Error('Transaction reverted');
    }

    // 7. 更新 Nonce
    await nonceManager.confirmNonce(this.wallet.address, txNonce);

    logger.info({
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
    }, 'Mint executed successfully');

    return {
      txHash: receipt.hash,
      blockNumber: BigInt(receipt.blockNumber),
    };
  }

  private async checkLimits(amount: bigint) {
    // 检查单笔限额
    const singleLimit = await limitService.getSingleLimit();
    if (amount > singleLimit) {
      throw new Error(`Amount ${amount} exceeds single limit ${singleLimit}`);
    }

    // 检查每日限额
    const dailyUsed = await limitService.getDailyUsed();
    const dailyLimit = await limitService.getDailyLimit();
    if (dailyUsed + amount > dailyLimit) {
      throw new Error(`Daily limit exceeded: used ${dailyUsed}, limit ${dailyLimit}`);
    }

    // 更新每日使用量
    await limitService.addDailyUsed(amount);
  }
}

export const mintExecutor = new MintExecutor();
```

### 6.4 API 服务

```typescript
// src/api/routes/status.ts

import { FastifyInstance } from 'fastify';
import { depositRepository } from '@/db/repositories/deposit-repository';
import { withdrawalRepository } from '@/db/repositories/withdrawal-repository';

export async function statusRoutes(fastify: FastifyInstance) {
  // 查询跨链状态
  fastify.get('/status/:txHash', async (request, reply) => {
    const { txHash } = request.params as { txHash: string };

    // 先查 Deposit
    let task = await depositRepository.findBySourceTxHash(txHash);
    let type = 'deposit';

    // 再查 Withdrawal
    if (!task) {
      task = await withdrawalRepository.findBySourceTxHash(txHash);
      type = 'withdrawal';
    }

    if (!task) {
      return reply.status(404).send({ error: 'Transaction not found' });
    }

    return {
      type,
      status: task.status,
      sourceChain: type === 'deposit' ? 'arbitrum' : 'rmc',
      targetChain: type === 'deposit' ? 'rmc' : 'arbitrum',
      sourceTxHash: task.sourceTxHash,
      targetTxHash: task.targetTxHash,
      amount: task.amount.toString(),
      user: task.user,
      confirmations: task.confirmations,
      createdAt: task.createdAt,
      completedAt: task.completedAt,
    };
  });

  // 查询用户的跨链历史
  fastify.get('/history/:address', async (request, reply) => {
    const { address } = request.params as { address: string };
    const { limit = 20, offset = 0 } = request.query as { limit?: number; offset?: number };

    const deposits = await depositRepository.findByUser(address, limit, offset);
    const withdrawals = await withdrawalRepository.findByUser(address, limit, offset);

    // 合并并排序
    const history = [
      ...deposits.map(d => ({ ...d, type: 'deposit' })),
      ...withdrawals.map(w => ({ ...w, type: 'withdrawal' })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return {
      total: history.length,
      items: history.slice(0, limit),
    };
  });

  // 查询待处理数量
  fastify.get('/pending', async (request, reply) => {
    const depositPending = await depositRepository.countByStatus(['PENDING', 'CONFIRMING', 'READY', 'EXECUTING']);
    const withdrawalPending = await withdrawalRepository.countByStatus(['PENDING', 'CONFIRMING', 'READY', 'EXECUTING']);

    return {
      deposits: depositPending,
      withdrawals: withdrawalPending,
      total: depositPending + withdrawalPending,
    };
  });

  // 健康检查
  fastify.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });
}
```

---

## 7. 配置与环境变量

### 7.1 环境变量

```bash
# .env.example

# 数据库
DATABASE_URL="postgresql://user:password@localhost:5432/rmc_relayer"

# Arbitrum
ARBITRUM_RPC_URL="https://arb-mainnet.g.alchemy.com/v2/xxx"
ARBITRUM_WS_RPC_URL="wss://arb-mainnet.g.alchemy.com/v2/xxx"

# RMC
RMC_RPC_URL="https://rpc.rmc.network"
RMC_WS_RPC_URL="wss://rpc.rmc.network"

# 合约地址
ARB_USDC_VAULT_ADDRESS="0x..."
USDR_ADDRESS="0x..."

# Relayer 钱包
RELAYER_PRIVATE_KEY="0x..."  # ⚠️ 生产环境使用 KMS

# 限额配置
SINGLE_LIMIT_USDC="100000"    # 单笔限额 10万 USDC
DAILY_LIMIT_USDC="1000000"    # 每日限额 100万 USDC

# Gas 配置
MAX_GAS_PRICE_GWEI="50"       # 最大 Gas Price

# API 服务
API_PORT="3001"
API_HOST="0.0.0.0"

# 告警
TELEGRAM_BOT_TOKEN="xxx"
TELEGRAM_CHAT_ID="xxx"

# 日志
LOG_LEVEL="info"
```

### 7.2 配置验证

```typescript
// src/config/env.ts

import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string(),

  ARBITRUM_RPC_URL: z.string().url(),
  ARBITRUM_WS_RPC_URL: z.string(),
  RMC_RPC_URL: z.string().url(),
  RMC_WS_RPC_URL: z.string(),

  ARB_USDC_VAULT_ADDRESS: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  USDR_ADDRESS: z.string().regex(/^0x[a-fA-F0-9]{40}$/),

  RELAYER_PRIVATE_KEY: z.string(),

  SINGLE_LIMIT_USDC: z.string().transform(Number),
  DAILY_LIMIT_USDC: z.string().transform(Number),
  MAX_GAS_PRICE_GWEI: z.string().transform(Number),

  API_PORT: z.string().transform(Number).default('3001'),
  API_HOST: z.string().default('0.0.0.0'),

  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),

  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export const env = envSchema.parse(process.env);
```

---

## 8. 运维与部署

### 8.1 Docker 部署

```dockerfile
# docker/Dockerfile

FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN npx prisma generate

FROM node:20-alpine AS runner

WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/prisma ./prisma

ENV NODE_ENV=production

CMD ["npm", "start"]
```

```yaml
# docker/docker-compose.yml

version: '3.8'

services:
  relayer:
    build:
      context: ..
      dockerfile: docker/Dockerfile
    restart: always
    env_file:
      - ../.env
    ports:
      - "3001:3001"
    depends_on:
      - postgres
    networks:
      - rmc-network

  postgres:
    image: postgres:15-alpine
    restart: always
    environment:
      POSTGRES_USER: relayer
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: rmc_relayer
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - rmc-network

volumes:
  postgres_data:

networks:
  rmc-network:
```

### 8.2 PM2 部署 (非 Docker)

```javascript
// ecosystem.config.js

module.exports = {
  apps: [
    {
      name: 'rmc-relayer',
      script: 'dist/index.js',
      instances: 1,  // 单实例
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
      },
      error_file: './logs/error.log',
      out_file: './logs/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
```

### 8.3 启动脚本

```bash
#!/bin/bash
# scripts/start.sh

set -e

echo "Running database migrations..."
npx prisma migrate deploy

echo "Starting relayer..."
if [ "$USE_PM2" = "true" ]; then
  pm2 start ecosystem.config.js
else
  node dist/index.js
fi
```

---

## 9. 监控与告警

### 9.1 关键指标

```typescript
// src/monitoring/metrics.ts

import { Registry, Counter, Gauge, Histogram } from 'prom-client';

export const registry = new Registry();

// 任务计数
export const taskCounter = new Counter({
  name: 'relayer_tasks_total',
  help: 'Total number of tasks',
  labelNames: ['type', 'status'],
  registers: [registry],
});

// 待处理任务数
export const pendingTasksGauge = new Gauge({
  name: 'relayer_pending_tasks',
  help: 'Number of pending tasks',
  labelNames: ['type'],
  registers: [registry],
});

// 处理延迟
export const processingLatency = new Histogram({
  name: 'relayer_processing_latency_seconds',
  help: 'Task processing latency in seconds',
  labelNames: ['type'],
  buckets: [60, 120, 300, 600, 1800, 3600],  // 1分钟到1小时
  registers: [registry],
});

// 交易 Gas 消耗
export const gasUsed = new Histogram({
  name: 'relayer_gas_used',
  help: 'Gas used per transaction',
  labelNames: ['type'],
  registers: [registry],
});
```

### 9.2 告警规则

```typescript
// src/monitoring/alerter.ts

interface Alert {
  level: 'info' | 'warning' | 'error';
  title: string;
  message: string;
  data?: Record<string, any>;
}

export class Alerter {
  async sendAlert(alert: Alert) {
    // Telegram 通知
    if (config.telegram.botToken && config.telegram.chatId) {
      await this.sendTelegram(alert);
    }

    // 也可以接入其他渠道: Slack, Email, PagerDuty 等
  }

  private async sendTelegram(alert: Alert) {
    const emoji = {
      info: 'ℹ️',
      warning: '⚠️',
      error: '🚨',
    };

    const text = `
${emoji[alert.level]} *${alert.title}*

${alert.message}

${alert.data ? '```json\n' + JSON.stringify(alert.data, null, 2) + '\n```' : ''}

_${new Date().toISOString()}_
    `.trim();

    await fetch(`https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: config.telegram.chatId,
        text,
        parse_mode: 'Markdown',
      }),
    });
  }
}
```

### 9.3 告警场景

| 场景 | 级别 | 说明 |
|------|------|------|
| 任务执行失败 | Error | 超过重试次数 |
| 待处理任务积压 | Warning | > 100 个待处理 |
| Gas Price 过高 | Warning | 超过阈值暂停 |
| RPC 连接断开 | Error | 需要重连 |
| 余额不足 | Error | Relayer 钱包余额低 |
| 每日限额达到 | Warning | 临近/达到限额 |

---

## 10. 安全考虑

### 10.1 私钥管理与多签

```
合约已预留多签能力，支持 M/N 配置:

MVP 阶段 (1/1 单签):
├── requiredSignatures = 1, totalRelayers = 1
├── 环境变量存储私钥
├── 单节点运行
└── 可直接调用 mint() 简化接口

生产环境 (2/3 或 3/5 多签):
├── 调用 updateRelayerConfig(M, N) 升级
├── 多个 Relayer 节点，各自持有不同私钥
├── 私钥存储在 AWS KMS / HashiCorp Vault
├── 签名聚合服务收集足够签名后提交
└── 无需修改合约代码

详见: docs/RMC-MultiSig-Relayer-Design.md
```

### 10.2 限额保护

```typescript
// 多层限额保护

1. 合约层 (推荐):
   ├── 单笔上限
   └── 每日上限

2. Relayer 层:
   ├── 单笔上限
   ├── 每日上限
   └── 动态限额 (异常检测)
```

### 10.3 监控告警

- 大额交易自动告警
- 异常频率检测
- 余额监控

---

## 11. 开发计划

### Phase 1: 核心功能 (Week 1)

- [ ] 项目初始化
- [ ] 数据库 Schema
- [ ] Arbitrum 事件监听
- [ ] Deposit 任务处理
- [ ] Mint 执行器

### Phase 2: 完善功能 (Week 2)

- [ ] RMC 事件监听
- [ ] Withdrawal 任务处理
- [ ] API 服务
- [ ] 限额管理

### Phase 3: 运维支持 (Week 3)

- [ ] Docker 部署
- [ ] 监控指标
- [ ] 告警通知
- [ ] 手动处理脚本
