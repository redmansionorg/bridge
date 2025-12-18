import { logger } from './monitoring/logger.js';
import { connectDatabase, disconnectDatabase } from './db/client.js';
import { arbitrumListener } from './core/listener/arbitrum-listener.js';
import { rmcListener } from './core/listener/rmc-listener.js';
import { depositProcessor } from './core/processor/deposit-processor.js';
import { withdrawalProcessor } from './core/processor/withdrawal-processor.js';
import { startApiServer, stopApiServer } from './api/server.js';
import { providers } from './blockchain/providers.js';
import { alerter } from './monitoring/alerter.js';

async function main(): Promise<void> {
  logger.info('Starting RMC Relayer (Bidirectional)...');

  try {
    // Connect to database
    await connectDatabase();

    // Start API server
    await startApiServer();

    // Start listeners for both directions (in parallel so they don't block each other)
    // Arbitrum → RMC (Deposit flow)
    // RMC → Arbitrum (Withdrawal flow)
    await Promise.all([
      arbitrumListener.start(),
      rmcListener.start(),
    ]);

    // Start processors for both directions
    await depositProcessor.start();
    await withdrawalProcessor.start();

    logger.info('RMC Relayer started successfully (Bidirectional bridge active)');

    // Send startup alert
    await alerter.sendAlert({
      level: 'info',
      title: 'Relayer Started',
      message: 'RMC Relayer service has started successfully (Bidirectional)',
    });

  } catch (error) {
    logger.error({ error }, 'Failed to start relayer');
    await alerter.sendAlert({
      level: 'error',
      title: 'Relayer Startup Failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
    process.exit(1);
  }
}

async function shutdown(): Promise<void> {
  logger.info('Shutting down RMC Relayer...');

  try {
    // Stop processors first
    await depositProcessor.stop();
    await withdrawalProcessor.stop();

    // Stop listeners
    await arbitrumListener.stop();
    await rmcListener.stop();

    // Stop API and cleanup
    await stopApiServer();
    await providers.destroy();
    await disconnectDatabase();

    logger.info('RMC Relayer shut down gracefully');
  } catch (error) {
    logger.error({ error }, 'Error during shutdown');
  }

  process.exit(0);
}

// Handle graceful shutdown
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Handle uncaught errors
process.on('uncaughtException', async (error) => {
  logger.error({ error }, 'Uncaught exception');
  await alerter.sendAlert({
    level: 'error',
    title: 'Uncaught Exception',
    message: error.message,
    data: { stack: error.stack },
  });
  process.exit(1);
});

process.on('unhandledRejection', async (reason) => {
  logger.error({ reason }, 'Unhandled rejection');
  await alerter.sendAlert({
    level: 'error',
    title: 'Unhandled Rejection',
    message: String(reason),
  });
});

// Start the application
main();
