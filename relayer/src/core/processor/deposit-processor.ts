import { DepositTask, TaskStatus } from '@prisma/client';
import { config } from '../../config/index.js';
import { createChildLogger } from '../../monitoring/logger.js';
import { depositRepository } from '../../db/repositories/deposit-repository.js';
import { syncRepository } from '../../db/repositories/sync-repository.js';
import { providers } from '../../blockchain/providers.js';
import { mintExecutor } from '../executor/mint-executor.js';
import { alerter } from '../../monitoring/alerter.js';

const logger = createChildLogger('deposit-processor');

export class DepositProcessor {
  private isRunning = false;
  private processTimer: NodeJS.Timeout | null = null;

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Processor already running');
      return;
    }

    this.isRunning = true;
    logger.info('Starting deposit processor...');

    // Start processing loop
    this.processLoop();

    logger.info('Deposit processor started');
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.processTimer) {
      clearTimeout(this.processTimer);
      this.processTimer = null;
    }

    logger.info('Deposit processor stopped');
  }

  private async processLoop(): Promise<void> {
    while (this.isRunning) {
      try {
        // Process tasks that need confirmation check
        await this.processPendingTasks();

        // Process tasks ready for execution
        await this.processReadyTasks();
      } catch (error) {
        logger.error({ error }, 'Error in deposit processor loop');
      }

      // Wait before next iteration
      await new Promise((r) => setTimeout(r, config.processing.intervalMs));
    }
  }

  /**
   * Update confirmation status for PENDING and CONFIRMING tasks
   */
  private async processPendingTasks(): Promise<void> {
    const tasks = await depositRepository.findByStatus(['PENDING', 'CONFIRMING']);

    if (tasks.length === 0) return;

    const currentBlock = await providers.getArbitrumBlockNumber();

    for (const task of tasks) {
      const confirmations = currentBlock - Number(task.sourceBlock);
      const isReady = confirmations >= config.processing.requiredConfirmations;

      await depositRepository.update(task.id, {
        confirmations,
        status: isReady ? 'READY' : 'CONFIRMING',
      });

      if (isReady) {
        logger.info({
          taskId: task.id,
          nonce: task.nonce.toString(),
          confirmations,
        }, 'Task ready for execution');
      }
    }
  }

  /**
   * Execute tasks that are READY
   */
  private async processReadyTasks(): Promise<void> {
    const tasks = await depositRepository.findByStatus(['READY']);

    for (const task of tasks) {
      if (!this.isRunning) break;

      await this.executeTask(task);
    }
  }

  private async executeTask(task: DepositTask): Promise<void> {
    const taskLog = {
      taskId: task.id,
      nonce: task.nonce.toString(),
      user: task.user,
      amount: task.amount.toString(),
    };

    logger.info(taskLog, 'Executing deposit task...');

    try {
      // Mark as executing
      await depositRepository.update(task.id, {
        status: 'EXECUTING',
        processedAt: new Date(),
      });

      // Execute mint
      const result = await mintExecutor.execute(task);

      // Mark as completed
      await depositRepository.update(task.id, {
        status: 'COMPLETED',
        targetTxHash: result.txHash,
        targetBlock: BigInt(result.blockNumber),
        targetTimestamp: new Date(),
        completedAt: new Date(),
      });

      // Mark nonce as processed
      await syncRepository.markNonceProcessed('arbitrum', task.nonce, result.txHash);

      logger.info({
        ...taskLog,
        targetTxHash: result.txHash,
      }, 'Deposit task completed');

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const retryCount = task.retryCount + 1;

      logger.error({
        ...taskLog,
        error: errorMessage,
        retryCount,
      }, 'Task execution failed');

      if (retryCount >= config.processing.maxRetries) {
        // Mark as failed
        await depositRepository.update(task.id, {
          status: 'FAILED',
          retryCount,
          lastError: errorMessage,
        });

        // Send alert
        await alerter.sendAlert({
          level: 'error',
          title: 'Deposit Task Failed',
          message: `Task ${task.id} failed after ${config.processing.maxRetries} retries: ${errorMessage}`,
          data: {
            taskId: task.id,
            nonce: task.nonce.toString(),
            user: task.user,
            amount: task.amount.toString(),
            error: errorMessage,
          },
        });
      } else {
        // Mark for retry
        await depositRepository.update(task.id, {
          status: 'READY',
          retryCount,
          lastError: errorMessage,
        });

        logger.warn({
          ...taskLog,
          retryCount,
        }, 'Task will be retried');
      }
    }
  }

  /**
   * Manually retry a failed task
   */
  async retryTask(taskId: string): Promise<void> {
    const task = await depositRepository.findById(taskId);

    if (!task) {
      throw new Error('Task not found');
    }

    if (task.status !== 'FAILED') {
      throw new Error(`Cannot retry task with status ${task.status}`);
    }

    await depositRepository.update(taskId, {
      status: 'READY',
      retryCount: 0,
      lastError: null,
    });

    logger.info({ taskId }, 'Task queued for retry');
  }
}

export const depositProcessor = new DepositProcessor();
