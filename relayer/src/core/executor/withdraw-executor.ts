import { WithdrawalTask } from '@prisma/client';
import { ethers } from 'ethers';
import { config } from '../../config/index.js';
import { createChildLogger } from '../../monitoring/logger.js';
import { providers } from '../../blockchain/providers.js';
import { arbUsdcVault } from '../../blockchain/contracts/arb-usdc-vault.js';
import { alerter } from '../../monitoring/alerter.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ArbUsdcVaultABI = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../blockchain/abis/ArbUsdcVault.json'), 'utf-8')
);

const logger = createChildLogger('withdraw-executor');

export interface WithdrawResult {
  txHash: string;
  blockNumber: number;
  gasUsed: bigint;
}

class WithdrawExecutor {
  /**
   * Execute withdrawal on Arbitrum Vault
   */
  async execute(task: WithdrawalTask): Promise<WithdrawResult> {
    // Check Vault is not paused
    const isPaused = await arbUsdcVault.isPaused();
    if (isPaused) {
      throw new Error('ArbUsdcVault contract is paused');
    }

    // Get required signatures count from Vault
    const wallet = providers.getRelayerWallet('arbitrum');
    const contract = new ethers.Contract(
      config.contracts.arbUsdcVault,
      ArbUsdcVaultABI,
      wallet
    );

    // For MVP (1/1 config), we sign ourselves
    // In production with multi-sig, this would collect signatures from aggregator
    return this.executeWithSignatures(task, contract, wallet);
  }

  /**
   * Execute withdrawal with multi-sig
   */
  private async executeWithSignatures(
    task: WithdrawalTask,
    contract: ethers.Contract,
    wallet: ethers.Wallet
  ): Promise<WithdrawResult> {
    const { user, amount, sourceTxHash, nonce } = task;

    logger.info({
      taskId: task.id,
      to: user,
      amount: amount.toString(),
      sourceTxHash,
      nonce: nonce.toString(),
    }, 'Executing withdrawal on Arbitrum...');

    // Ensure sourceTxHash is properly formatted as bytes32
    const rmcTxHash = sourceTxHash.startsWith('0x')
      ? sourceTxHash
      : `0x${sourceTxHash}`;

    // Sign the withdrawal message
    const signature = await this.signWithdrawMessage(
      wallet,
      user,
      amount,
      rmcTxHash,
      nonce
    );

    // Estimate gas
    let gasEstimate: bigint;
    try {
      gasEstimate = await contract.withdrawWithSignatures.estimateGas(
        user,
        amount,
        rmcTxHash,
        nonce,
        [signature]
      );
    } catch (error) {
      logger.error({ error }, 'Gas estimation failed');
      throw new Error(`Gas estimation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    const gasLimit = (gasEstimate * 150n) / 100n; // 50% buffer for L2

    // Check gas price
    const feeData = await wallet.provider!.getFeeData();
    const maxGasPrice = ethers.parseUnits(config.relayer.maxGasPriceGwei.toString(), 'gwei');

    if (feeData.gasPrice && feeData.gasPrice > maxGasPrice) {
      throw new Error(`Gas price too high: ${ethers.formatUnits(feeData.gasPrice, 'gwei')} gwei`);
    }

    // Send transaction
    const tx = await contract.withdrawWithSignatures(
      user,
      amount,
      rmcTxHash,
      nonce,
      [signature],
      { gasLimit }
    );

    logger.info({ txHash: tx.hash }, 'Withdrawal transaction sent, waiting for confirmation...');

    // Wait for confirmation
    const receipt = await tx.wait(1);

    if (receipt.status === 0) {
      throw new Error('Withdrawal transaction reverted');
    }

    logger.info({
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
    }, 'Withdrawal executed successfully');

    return {
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
    };
  }

  /**
   * Sign withdrawal message for multi-sig verification
   * Must match contract's message hash construction:
   * keccak256(abi.encodePacked(chainId, contractAddr, recipient, amount, rmcTxHash, rmcNonce))
   */
  private async signWithdrawMessage(
    wallet: ethers.Wallet,
    to: string,
    amount: bigint,
    rmcTxHash: string,
    rmcNonce: bigint
  ): Promise<string> {
    const chainId = config.arbitrum.chainId;

    // Build message hash matching contract's verification logic
    const messageHash = ethers.solidityPackedKeccak256(
      ['uint256', 'address', 'address', 'uint256', 'bytes32', 'uint256'],
      [
        chainId,
        config.contracts.arbUsdcVault,
        to,
        amount,
        rmcTxHash,
        rmcNonce,
      ]
    );

    // Sign with EIP-191 prefix
    return wallet.signMessage(ethers.getBytes(messageHash));
  }
}

export const withdrawExecutor = new WithdrawExecutor();
