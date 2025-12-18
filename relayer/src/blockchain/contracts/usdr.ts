import { ethers, Contract } from 'ethers';
import { config } from '../../config/index.js';
import { providers } from '../providers.js';
import { createChildLogger } from '../../monitoring/logger.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USDRABIABI = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../abis/USDR.json'), 'utf-8')
);

const logger = createChildLogger('usdr-contract');

export interface MintResult {
  txHash: string;
  blockNumber: number;
  gasUsed: bigint;
}

class USDRContract {
  private contract: Contract | null = null;

  getContract(): Contract {
    if (!this.contract) {
      this.contract = new ethers.Contract(
        config.contracts.usdr,
        USDRABIABI,
        providers.getRmcProvider()
      );
    }
    return this.contract;
  }

  getSignerContract(): Contract {
    const wallet = providers.getRelayerWallet('rmc');
    return new ethers.Contract(
      config.contracts.usdr,
      USDRABIABI,
      wallet
    );
  }

  async getRequiredSignatures(): Promise<bigint> {
    return this.getContract().requiredSignatures();
  }

  async isMintProcessed(mintId: string): Promise<boolean> {
    return this.getContract().processedMints(mintId);
  }

  async isPaused(): Promise<boolean> {
    return this.getContract().paused();
  }

  async balanceOf(address: string): Promise<bigint> {
    return this.getContract().balanceOf(address);
  }

  /**
   * Mint USDR (simple version for 1/1 configuration)
   */
  async mint(to: string, amount: bigint): Promise<MintResult> {
    const contract = this.getSignerContract();
    const wallet = providers.getRelayerWallet('rmc');

    logger.info({
      to,
      amount: amount.toString(),
      relayer: wallet.address,
    }, 'Executing mint...');

    // Estimate gas
    const gasEstimate = await contract.mint.estimateGas(to, amount);
    const gasLimit = (gasEstimate * 120n) / 100n; // 20% buffer

    // Check gas price
    const feeData = await wallet.provider!.getFeeData();
    const maxGasPrice = ethers.parseUnits(config.relayer.maxGasPriceGwei.toString(), 'gwei');

    if (feeData.gasPrice && feeData.gasPrice > maxGasPrice) {
      throw new Error(`Gas price too high: ${ethers.formatUnits(feeData.gasPrice, 'gwei')} gwei`);
    }

    // Send transaction
    const tx = await contract.mint(to, amount, {
      gasLimit,
    });

    logger.info({ txHash: tx.hash }, 'Transaction sent, waiting for confirmation...');

    // Wait for confirmation
    const receipt = await tx.wait(1);

    if (receipt.status === 0) {
      throw new Error('Transaction reverted');
    }

    logger.info({
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
    }, 'Mint executed successfully');

    return {
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
    };
  }

  /**
   * Mint USDR with multi-sig (for M/N configuration)
   */
  async mintWithSignatures(
    to: string,
    amount: bigint,
    sourceChain: string,
    sourceTxHash: string,
    sourceNonce: bigint,
    signatures: string[]
  ): Promise<MintResult> {
    const contract = this.getSignerContract();
    const wallet = providers.getRelayerWallet('rmc');

    const sourceChainBytes = ethers.id(sourceChain);
    const sourceTxHashBytes = sourceTxHash.startsWith('0x')
      ? sourceTxHash
      : `0x${sourceTxHash}`;

    logger.info({
      to,
      amount: amount.toString(),
      sourceNonce: sourceNonce.toString(),
      signaturesCount: signatures.length,
    }, 'Executing mintWithSignatures...');

    // Estimate gas
    const gasEstimate = await contract.mintWithSignatures.estimateGas(
      to,
      amount,
      sourceChainBytes,
      sourceTxHashBytes,
      sourceNonce,
      signatures
    );
    const gasLimit = (gasEstimate * 120n) / 100n;

    // Send transaction
    const tx = await contract.mintWithSignatures(
      to,
      amount,
      sourceChainBytes,
      sourceTxHashBytes,
      sourceNonce,
      signatures,
      { gasLimit }
    );

    const receipt = await tx.wait(1);

    if (receipt.status === 0) {
      throw new Error('Transaction reverted');
    }

    return {
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
    };
  }

  /**
   * Sign a mint message (for multi-sig aggregation)
   */
  async signMintMessage(
    to: string,
    amount: bigint,
    sourceChain: string,
    sourceTxHash: string,
    sourceNonce: bigint
  ): Promise<string> {
    const wallet = providers.getRelayerWallet('rmc');
    const chainId = config.rmc.chainId;

    const messageHash = ethers.solidityPackedKeccak256(
      ['uint256', 'address', 'address', 'uint256', 'bytes32', 'bytes32', 'uint256'],
      [
        chainId,
        config.contracts.usdr,
        to,
        amount,
        ethers.id(sourceChain),
        sourceTxHash,
        sourceNonce,
      ]
    );

    return wallet.signMessage(ethers.getBytes(messageHash));
  }
}

export const usdr = new USDRContract();
