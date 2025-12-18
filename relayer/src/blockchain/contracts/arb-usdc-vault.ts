import { ethers, Contract } from 'ethers';
import { config } from '../../config/index.js';
import { providers } from '../providers.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ArbUsdcVaultABI = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../abis/ArbUsdcVault.json'), 'utf-8')
);

export interface DepositedEvent {
  user: string;
  amount: bigint;
  nonce: bigint;
  timestamp: bigint;
  fee: bigint;
  txHash: string;
  blockNumber: number;
}

class ArbUsdcVaultContract {
  private contract: Contract | null = null;
  private wsContract: Contract | null = null;

  getContract(): Contract {
    if (!this.contract) {
      this.contract = new ethers.Contract(
        config.contracts.arbUsdcVault,
        ArbUsdcVaultABI,
        providers.getArbitrumProvider()
      );
    }
    return this.contract;
  }

  getWsContract(): Contract | null {
    const wsProvider = providers.getArbitrumWsProvider();
    if (!wsProvider) return null;

    if (!this.wsContract) {
      this.wsContract = new ethers.Contract(
        config.contracts.arbUsdcVault,
        ArbUsdcVaultABI,
        wsProvider
      );
    }
    return this.wsContract;
  }

  async getDepositNonce(): Promise<bigint> {
    return this.getContract().depositNonce();
  }

  async isDepositProcessed(nonce: bigint): Promise<boolean> {
    return this.getContract().processedDeposits(nonce);
  }

  async isPaused(): Promise<boolean> {
    return this.getContract().paused();
  }

  async queryDepositedEvents(fromBlock: number, toBlock: number): Promise<DepositedEvent[]> {
    const contract = this.getContract();
    const filter = contract.filters.Deposited();
    const events = await contract.queryFilter(filter, fromBlock, toBlock);

    return events.map((event) => {
      const log = event as ethers.EventLog;
      return {
        user: log.args[0] as string,
        amount: log.args[1] as bigint,
        nonce: log.args[2] as bigint,
        timestamp: log.args[3] as bigint,
        fee: log.args[4] as bigint,
        txHash: log.transactionHash,
        blockNumber: log.blockNumber,
      };
    });
  }

  onDeposited(callback: (event: DepositedEvent) => void): void {
    const wsContract = this.getWsContract();
    if (!wsContract) {
      // Fall back to polling if no WebSocket
      return;
    }

    wsContract.on('Deposited', (user, amount, nonce, timestamp, fee, event) => {
      callback({
        user,
        amount,
        nonce,
        timestamp,
        fee,
        txHash: event.log.transactionHash,
        blockNumber: event.log.blockNumber,
      });
    });
  }

  removeAllListeners(): void {
    this.wsContract?.removeAllListeners();
  }
}

export const arbUsdcVault = new ArbUsdcVaultContract();
