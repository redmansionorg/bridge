import { config } from '../../config/index.js';
import { createChildLogger } from '../../monitoring/logger.js';
import { depositRepository } from '../../db/repositories/deposit-repository.js';
import { syncRepository } from '../../db/repositories/sync-repository.js';
import { arbUsdcVault, DepositedEvent } from '../../blockchain/contracts/arb-usdc-vault.js';
import { providers } from '../../blockchain/providers.js';
import { alerter } from '../../monitoring/alerter.js';

const logger = createChildLogger('arbitrum-listener');

const CHAIN_NAME = 'arbitrum';
const BLOCKS_PER_QUERY = 10; // Query 10 blocks at a time (Alchemy free tier limit)
const POLL_INTERVAL_MS = 15000; // Poll every 15 seconds if no WebSocket

export class ArbitrumListener {
  private isRunning = false;
  private pollTimer: NodeJS.Timeout | null = null;

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Listener already running');
      return;
    }

    this.isRunning = true;
    logger.info('Starting Arbitrum listener...');

    // Try WebSocket first, fall back to polling
    const wsContract = arbUsdcVault.getWsContract();

    if (wsContract) {
      // Use WebSocket for real-time events
      arbUsdcVault.onDeposited(async (event) => {
        try {
          await this.handleDepositedEvent(event);
        } catch (error) {
          logger.error({ error, event }, 'Error handling Deposited event');
        }
      });
      logger.info('Using WebSocket for event listening');
    }

    // Start polling immediately (don't wait for historical sync)
    this.startPolling();

    // Do historical sync in background (non-blocking)
    this.syncHistoricalEvents().catch((err) => {
      logger.error({ error: err }, 'Historical sync failed');
    });

    logger.info('Arbitrum listener started');
  }

  async stop(): Promise<void> {
    this.isRunning = false;

    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }

    arbUsdcVault.removeAllListeners();
    logger.info('Arbitrum listener stopped');
  }

  private async handleDepositedEvent(event: DepositedEvent): Promise<void> {
    const { user, amount, nonce, timestamp, fee, txHash, blockNumber } = event;

    logger.info({
      user,
      amount: amount.toString(),
      nonce: nonce.toString(),
      txHash,
    }, 'Deposited event received');

    // Check if already exists
    const existing = await depositRepository.findByNonce(nonce);
    if (existing) {
      logger.debug({ nonce: nonce.toString() }, 'Deposit already exists, skipping');
      return;
    }

    // Check if this nonce was already processed
    const isProcessed = await syncRepository.isNonceProcessed(CHAIN_NAME, nonce);
    if (isProcessed) {
      logger.debug({ nonce: nonce.toString() }, 'Nonce already processed, skipping');
      return;
    }

    // Create deposit task
    await depositRepository.create({
      sourceTxHash: txHash,
      sourceBlock: BigInt(blockNumber),
      sourceTimestamp: new Date(Number(timestamp) * 1000),
      nonce,
      user: user.toLowerCase(),
      amount,
      fee,
      status: 'PENDING',
    });

    logger.info({
      nonce: nonce.toString(),
      user,
      amount: amount.toString(),
    }, 'Deposit task created');

    // Alert for large deposits
    if (amount > config.limits.singleLimit / 2n) {
      await alerter.sendAlert({
        level: 'info',
        title: 'Large Deposit Detected',
        message: `User ${user} deposited ${Number(amount) / 1e6} USDC`,
        data: { user, amount: amount.toString(), nonce: nonce.toString() },
      });
    }
  }

  private async syncHistoricalEvents(): Promise<void> {
    logger.info('Syncing historical events...');

    let lastSyncedBlock = await syncRepository.getLastSyncedBlock(CHAIN_NAME);
    const currentBlock = await providers.getArbitrumBlockNumber();

    // If never synced, start from a reasonable point (e.g., 1000 blocks ago)
    if (lastSyncedBlock === null) {
      lastSyncedBlock = BigInt(Math.max(0, currentBlock - 1000));
      logger.info({ startBlock: lastSyncedBlock.toString() }, 'First sync, starting from recent block');
    }

    let fromBlock = Number(lastSyncedBlock) + 1;
    let synced = 0;

    while (fromBlock <= currentBlock && this.isRunning) {
      const toBlock = Math.min(fromBlock + BLOCKS_PER_QUERY - 1, currentBlock);

      try {
        const events = await arbUsdcVault.queryDepositedEvents(fromBlock, toBlock);

        for (const event of events) {
          await this.handleDepositedEvent(event);
          synced++;
        }

        // Update sync state
        await syncRepository.setLastSyncedBlock(CHAIN_NAME, BigInt(toBlock));

        if (events.length > 0) {
          logger.info({
            fromBlock,
            toBlock,
            eventsCount: events.length,
          }, 'Synced block range');
        }

        fromBlock = toBlock + 1;
      } catch (error) {
        logger.error({ error, fromBlock, toBlock }, 'Error syncing block range');
        // Wait a bit before retrying
        await new Promise((r) => setTimeout(r, 5000));
      }
    }

    logger.info({ synced, currentBlock }, 'Historical sync completed');
  }

  private startPolling(): void {
    const poll = async () => {
      if (!this.isRunning) return;

      try {
        const lastSyncedBlock = await syncRepository.getLastSyncedBlock(CHAIN_NAME);
        const currentBlock = await providers.getArbitrumBlockNumber();

        if (lastSyncedBlock !== null && currentBlock > Number(lastSyncedBlock)) {
          let fromBlock = Number(lastSyncedBlock) + 1;

          // Process in chunks to respect Alchemy free tier limit
          while (fromBlock <= currentBlock && this.isRunning) {
            const toBlock = Math.min(fromBlock + BLOCKS_PER_QUERY - 1, currentBlock);

            const events = await arbUsdcVault.queryDepositedEvents(fromBlock, toBlock);

            for (const event of events) {
              await this.handleDepositedEvent(event);
            }

            await syncRepository.setLastSyncedBlock(CHAIN_NAME, BigInt(toBlock));
            fromBlock = toBlock + 1;
          }
        }
      } catch (error) {
        logger.error({ error }, 'Error in polling loop');
      }

      // Schedule next poll
      this.pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
    };

    // Start polling
    this.pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
  }
}

export const arbitrumListener = new ArbitrumListener();
