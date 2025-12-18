import { ethers } from 'ethers';
import { config } from '../../config/index.js';
import { createChildLogger } from '../../monitoring/logger.js';
import { withdrawalRepository } from '../../db/repositories/withdrawal-repository.js';
import { syncRepository } from '../../db/repositories/sync-repository.js';
import { providers } from '../../blockchain/providers.js';
import { alerter } from '../../monitoring/alerter.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USDRABIABI = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../blockchain/abis/USDR.json'), 'utf-8')
);

const logger = createChildLogger('rmc-listener');

const CHAIN_NAME = 'rmc';
const BLOCKS_PER_QUERY = 100; // RMC doesn't have the same limits as Alchemy
const POLL_INTERVAL_MS = 10000; // Poll every 10 seconds
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export interface BurnEvent {
  user: string;
  amount: bigint;
  txHash: string;
  blockNumber: number;
  timestamp: number;
}

export class RmcListener {
  private isRunning = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private contract: ethers.Contract | null = null;
  private burnNonce = 0n;

  private getContract(): ethers.Contract {
    if (!this.contract) {
      this.contract = new ethers.Contract(
        config.contracts.usdr,
        USDRABIABI,
        providers.getRmcProvider()
      );
    }
    return this.contract;
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('RMC Listener already running');
      return;
    }

    this.isRunning = true;
    logger.info('Starting RMC listener...');

    // Initialize burn nonce from database
    await this.initializeBurnNonce();

    // Start polling immediately (don't wait for historical sync)
    this.startPolling();

    // Sync historical events in background (non-blocking)
    this.syncHistoricalEvents().catch((err) => {
      logger.error({ error: err }, 'Historical burn sync failed');
    });

    logger.info('RMC listener started');
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }

    logger.info('RMC listener stopped');
  }

  private async initializeBurnNonce(): Promise<void> {
    // Get the highest nonce from existing withdrawal tasks (authoritative source)
    const maxNonce = await withdrawalRepository.getMaxNonce();
    this.burnNonce = maxNonce !== null ? maxNonce + 1n : 0n;
    logger.info({ burnNonce: this.burnNonce.toString() }, 'Initialized burn nonce from database');
  }

  private async handleBurnEvent(event: BurnEvent): Promise<void> {
    const { user, amount, txHash, blockNumber, timestamp } = event;

    logger.info({
      user,
      amount: amount.toString(),
      txHash,
    }, 'Burn event received');

    // Check if already exists by txHash (primary deduplication)
    const existing = await withdrawalRepository.findBySourceTxHash(txHash);
    if (existing) {
      logger.debug({ txHash }, 'Withdrawal already exists, skipping');
      return;
    }

    // Generate a unique nonce for this burn
    const nonce = this.burnNonce++;

    // Create withdrawal task
    await withdrawalRepository.create({
      sourceTxHash: txHash,
      sourceBlock: BigInt(blockNumber),
      sourceTimestamp: new Date(timestamp * 1000),
      nonce,
      user: user.toLowerCase(),
      amount,
      status: 'PENDING',
    });

    logger.info({
      nonce: nonce.toString(),
      user,
      amount: amount.toString(),
    }, 'Withdrawal task created');

    // Alert for large withdrawals
    if (amount > config.limits.singleLimit / 2n) {
      await alerter.sendAlert({
        level: 'info',
        title: 'Large Withdrawal Detected',
        message: `User ${user} burned ${Number(amount) / 1e6} USDR`,
        data: { user, amount: amount.toString(), nonce: nonce.toString() },
      });
    }
  }

  private async syncHistoricalEvents(): Promise<void> {
    logger.info('Syncing historical burn events...');

    let lastSyncedBlock = await syncRepository.getLastSyncedBlock(CHAIN_NAME);
    const currentBlock = await providers.getRmcBlockNumber();

    // If never synced, start from a reasonable point
    if (lastSyncedBlock === null) {
      lastSyncedBlock = BigInt(Math.max(0, currentBlock - 1000));
      logger.info({ startBlock: lastSyncedBlock.toString() }, 'First sync, starting from recent block');
    }

    let fromBlock = Number(lastSyncedBlock) + 1;
    let synced = 0;

    while (fromBlock <= currentBlock && this.isRunning) {
      const toBlock = Math.min(fromBlock + BLOCKS_PER_QUERY - 1, currentBlock);

      try {
        const events = await this.queryBurnEvents(fromBlock, toBlock);

        for (const event of events) {
          await this.handleBurnEvent(event);
          synced++;
        }

        // Update sync state
        await syncRepository.setLastSyncedBlock(CHAIN_NAME, BigInt(toBlock));

        if (events.length > 0) {
          logger.info({
            fromBlock,
            toBlock,
            eventsCount: events.length,
          }, 'Synced burn events in block range');
        }

        fromBlock = toBlock + 1;
      } catch (error) {
        logger.error({ error, fromBlock, toBlock }, 'Error syncing burn events');
        await new Promise((r) => setTimeout(r, 5000));
      }
    }

    logger.info({ synced, currentBlock }, 'Historical burn sync completed');
  }

  private async queryBurnEvents(fromBlock: number, toBlock: number): Promise<BurnEvent[]> {
    const contract = this.getContract();

    // Query Transfer events where 'to' is zero address (burn)
    const filter = contract.filters.Transfer(null, ZERO_ADDRESS);
    const events = await contract.queryFilter(filter, fromBlock, toBlock);

    const burnEvents: BurnEvent[] = [];

    for (const event of events) {
      const log = event as ethers.EventLog;
      const block = await log.getBlock();

      burnEvents.push({
        user: log.args[0] as string, // from
        amount: log.args[2] as bigint, // value
        txHash: log.transactionHash,
        blockNumber: log.blockNumber,
        timestamp: block.timestamp,
      });
    }

    return burnEvents;
  }

  private startPolling(): void {
    const poll = async () => {
      if (!this.isRunning) return;

      try {
        const lastSyncedBlock = await syncRepository.getLastSyncedBlock(CHAIN_NAME);
        const currentBlock = await providers.getRmcBlockNumber();

        if (lastSyncedBlock !== null && currentBlock > Number(lastSyncedBlock)) {
          const fromBlock = Number(lastSyncedBlock) + 1;
          const events = await this.queryBurnEvents(fromBlock, currentBlock);

          for (const event of events) {
            await this.handleBurnEvent(event);
          }

          await syncRepository.setLastSyncedBlock(CHAIN_NAME, BigInt(currentBlock));
        }
      } catch (error) {
        logger.error({ error }, 'Error in RMC polling loop');
      }

      // Schedule next poll
      this.pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
    };

    // Start polling
    this.pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
  }
}

export const rmcListener = new RmcListener();
