import { DepositTask } from '@prisma/client';
import { config } from '../../config/index.js';
import { createChildLogger } from '../../monitoring/logger.js';
import { usdr, MintResult } from '../../blockchain/contracts/usdr.js';
import { depositRepository } from '../../db/repositories/deposit-repository.js';
import { alerter } from '../../monitoring/alerter.js';

const logger = createChildLogger('mint-executor');

class MintExecutor {
  /**
   * Execute mint for a deposit task
   */
  async execute(task: DepositTask): Promise<MintResult> {
    // Check contract is not paused
    const isPaused = await usdr.isPaused();
    if (isPaused) {
      throw new Error('USDR contract is paused');
    }

    // Check limits
    await this.checkLimits(task.amount);

    // Get required signatures count
    const requiredSigs = await usdr.getRequiredSignatures();

    if (requiredSigs === 1n) {
      // Simple mint for 1/1 configuration
      return this.executeSimpleMint(task);
    } else {
      // Multi-sig mint
      return this.executeMultiSigMint(task);
    }
  }

  /**
   * Simple mint (1/1 configuration)
   */
  private async executeSimpleMint(task: DepositTask): Promise<MintResult> {
    logger.info({
      taskId: task.id,
      to: task.user,
      amount: task.amount.toString(),
    }, 'Executing simple mint...');

    // task.amount is already the net amount (fee was deducted in Vault contract)
    return usdr.mint(task.user, task.amount);
  }

  /**
   * Multi-sig mint (M/N configuration)
   */
  private async executeMultiSigMint(task: DepositTask): Promise<MintResult> {
    logger.info({
      taskId: task.id,
      to: task.user,
      amount: task.amount.toString(),
    }, 'Executing multi-sig mint...');

    // For multi-sig, we need to collect signatures from other relayers
    // In MVP, we just sign ourselves and submit
    // In production, this would interact with signature aggregator service
    // task.amount is already the net amount (fee was deducted in Vault contract)

    const signature = await usdr.signMintMessage(
      task.user,
      task.amount,
      'arbitrum',
      task.sourceTxHash,
      task.nonce
    );

    return usdr.mintWithSignatures(
      task.user,
      task.amount,
      'arbitrum',
      task.sourceTxHash,
      task.nonce,
      [signature]
    );
  }

  /**
   * Check mint limits
   */
  private async checkLimits(amount: bigint): Promise<void> {
    // Check single limit
    if (amount > config.limits.singleLimit) {
      throw new Error(
        `Amount ${amount} exceeds single limit ${config.limits.singleLimit}`
      );
    }

    // Check daily limit
    const today = new Date();
    const dailyAmount = await depositRepository.getDailyAmount(today);

    if (dailyAmount + amount > config.limits.dailyLimit) {
      // Alert about limit
      await alerter.sendAlert({
        level: 'warning',
        title: 'Daily Limit Approaching',
        message: `Daily mint amount: ${Number(dailyAmount) / 1e6} USDC, Limit: ${Number(config.limits.dailyLimit) / 1e6} USDC`,
        data: {
          dailyAmount: dailyAmount.toString(),
          dailyLimit: config.limits.dailyLimit.toString(),
          requestedAmount: amount.toString(),
        },
      });

      throw new Error(
        `Daily limit exceeded: ${dailyAmount + amount} > ${config.limits.dailyLimit}`
      );
    }
  }
}

export const mintExecutor = new MintExecutor();
