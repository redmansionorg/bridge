import { ethers } from 'ethers';
import { config } from '../config/index.js';
import { createChildLogger } from '../monitoring/logger.js';

const logger = createChildLogger('providers');

class ProviderManager {
  private arbitrumProvider: ethers.JsonRpcProvider | null = null;
  private arbitrumWsProvider: ethers.WebSocketProvider | null = null;
  private rmcProvider: ethers.JsonRpcProvider | null = null;
  private relayerWallet: ethers.Wallet | null = null;

  getArbitrumProvider(): ethers.JsonRpcProvider {
    if (!this.arbitrumProvider) {
      this.arbitrumProvider = new ethers.JsonRpcProvider(
        config.arbitrum.rpcUrl,
        {
          chainId: config.arbitrum.chainId,
          name: config.arbitrum.name,
        }
      );
      logger.info({ rpcUrl: config.arbitrum.rpcUrl }, 'Arbitrum provider initialized');
    }
    return this.arbitrumProvider;
  }

  getArbitrumWsProvider(): ethers.WebSocketProvider | null {
    if (!config.arbitrum.wsUrl) {
      logger.warn('No WebSocket URL configured for Arbitrum, using polling');
      return null;
    }

    if (!this.arbitrumWsProvider) {
      this.arbitrumWsProvider = new ethers.WebSocketProvider(
        config.arbitrum.wsUrl,
        {
          chainId: config.arbitrum.chainId,
          name: config.arbitrum.name,
        }
      );

      this.arbitrumWsProvider.on('error', (error) => {
        logger.error({ error }, 'Arbitrum WebSocket error');
      });

      logger.info('Arbitrum WebSocket provider initialized');
    }
    return this.arbitrumWsProvider;
  }

  getRmcProvider(): ethers.JsonRpcProvider {
    if (!this.rmcProvider) {
      this.rmcProvider = new ethers.JsonRpcProvider(
        config.rmc.rpcUrl,
        {
          chainId: config.rmc.chainId,
          name: config.rmc.name,
        }
      );
      logger.info({ rpcUrl: config.rmc.rpcUrl }, 'RMC provider initialized');
    }
    return this.rmcProvider;
  }

  getRelayerWallet(chain: 'arbitrum' | 'rmc'): ethers.Wallet {
    const provider = chain === 'arbitrum'
      ? this.getArbitrumProvider()
      : this.getRmcProvider();

    return new ethers.Wallet(config.relayer.privateKey, provider);
  }

  async getArbitrumBlockNumber(): Promise<number> {
    return this.getArbitrumProvider().getBlockNumber();
  }

  async getRmcBlockNumber(): Promise<number> {
    return this.getRmcProvider().getBlockNumber();
  }

  async getRelayerBalance(chain: 'arbitrum' | 'rmc'): Promise<bigint> {
    const wallet = this.getRelayerWallet(chain);
    return wallet.provider!.getBalance(wallet.address);
  }

  async destroy(): Promise<void> {
    if (this.arbitrumWsProvider) {
      await this.arbitrumWsProvider.destroy();
      this.arbitrumWsProvider = null;
    }
    this.arbitrumProvider = null;
    this.rmcProvider = null;
    logger.info('Providers destroyed');
  }
}

export const providers = new ProviderManager();
