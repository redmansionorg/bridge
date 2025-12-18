import { WithdrawalTask } from '@prisma/client';
import { config } from '../../config/index.js';
import { createChildLogger } from '../../monitoring/logger.js';
import { withdrawalRepository } from '../../db/repositories/withdrawal-repository.js';
import { syncRepository } from '../../db/repositories/sync-repository.js';
import { providers } from '../../blockchain/providers.js';
import { withdrawExecutor } from '../executor/withdraw-executor.js';
import { alerter } from '../../monitoring/alerter.js';

const logger = createChildLogger('withdrawal-processor');

// RMC has faster block times, fewer confirmations needed
const RMC_REQUIRED_CONFIRMATIONS = 6;

export class WithdrawalProcessor {
  private isRunning = false;

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Withdrawal processor already running');
      return;
    }

    this.isRunning = true;
    logger.info('Starting withdrawal processor...');

    // Start processing loop
    this.processLoop();

    logger.info('Withdrawal processor started');
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    logger.info('Withdrawal processor stopped');
  }

  private async processLoop(): Promise<void> {
    while (this.isRunning) {
      try {
        // Process tasks that need confirmation check
        await this.processPendingTasks();

        // Process tasks ready for execution
        await this.processReadyTasks();
      } catch (error) {
        logger.error({ error }, 'Error in withdrawal processor loop');
      }

      // Wait before next iteration
      await new Promise((r) => setTimeout(r, config.processing.intervalMs));
    }
  }

  /**
   * Update confirmation status for PENDING and CONFIRMING tasks
   */
  private async processPendingTasks(): Promise<void> {
    const tasks = await withdrawalRepository.findByStatus(['PENDING', 'CONFIRMING']);

    if (tasks.length === 0) return;

    const currentBlock = await providers.getRmcBlockNumber();

    for (const task of tasks) {
      const confirmations = currentBlock - Number(task.sourceBlock);
      const isReady = confirmations >= RMC_REQUIRED_CONFIRMATIONS;

      await withdrawalRepository.update(task.id, {
        confirmations,
        status: isReady ? 'READY' : 'CONFIRMING',
      });

      if (isReady) {
        logger.info({
          taskId: task.id,
          nonce: task.nonce.toString(),
          confirmations,
        }, 'Withdrawal task ready for execution');
      }
    }
  }

  /**
   * Execute tasks that are READY
   */
  private async processReadyTasks(): Promise<void> {
    const tasks = await withdrawalRepository.findByStatus(['READY']);

    for (const task of tasks) {
      if (!this.isRunning) break;

      await this.executeTask(task);
    }
  }

  private async executeTask(task: WithdrawalTask): Promise<void> {
    const taskLog = {
      taskId: task.id,
      nonce: task.nonce.toString(),
      user: task.user,
      amount: task.amount.toString(),
    };

    logger.info(taskLog, 'Executing withdrawal task...');

    try {
      // Mark as executing
      await withdrawalRepository.update(task.id, {
        status: 'EXECUTING',
        processedAt: new Date(),
      });

      // Execute withdraw on Arbitrum Vault
      const result = await withdrawExecutor.execute(task);

      // Mark as completed
      await withdrawalRepository.update(task.id, {
        status: 'COMPLETED',
        targetTxHash: result.txHash,
        targetBlock: BigInt(result.blockNumber),
        targetTimestamp: new Date(),
        completedAt: new Date(),
      });

      // Mark nonce as processed
      await syncRepository.markNonceProcessed('rmc', task.nonce, result.txHash);

      logger.info({
        ...taskLog,
        targetTxHash: result.txHash,
      }, 'Withdrawal task completed');

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const retryCount = task.retryCount + 1;

      logger.error({
        ...taskLog,
        error: errorMessage,
        retryCount,
      }, 'Withdrawal task execution failed');

      if (retryCount >= config.processing.maxRetries) {
        // Mark as failed
        await withdrawalRepository.update(task.id, {
          status: 'FAILED',
          retryCount,
          lastError: errorMessage,
        });

        // Send alert
        await alerter.sendAlert({
          level: 'error',
          title: 'Withdrawal Task Failed',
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
        await withdrawalRepository.update(task.id, {
          status: 'READY',
          retryCount,
          lastError: errorMessage,
        });

        logger.warn({
          ...taskLog,
          retryCount,
        }, 'Withdrawal task will be retried');
      }
    }
  }

  /**
   * Manually retry a failed task
   */
  async retryTask(taskId: string): Promise<void> {
    const task = await withdrawalRepository.findById(taskId);

    if (!task) {
      throw new Error('Task not found');
    }

    if (task.status !== 'FAILED') {
      throw new Error(`Cannot retry task with status ${task.status}`);
    }

    await withdrawalRepository.update(taskId, {
      status: 'READY',
      retryCount: 0,
      lastError: null,
    });

    logger.info({ taskId }, 'Withdrawal task queued for retry');
  }
}

export const withdrawalProcessor = new WithdrawalProcessor();
