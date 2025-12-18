import { prisma } from '../client.js';

class SyncRepository {
  async getLastSyncedBlock(chain: string): Promise<bigint | null> {
    const state = await prisma.syncState.findUnique({
      where: { chain },
    });
    return state?.lastSyncedBlock ?? null;
  }

  async setLastSyncedBlock(chain: string, block: bigint): Promise<void> {
    await prisma.syncState.upsert({
      where: { chain },
      update: { lastSyncedBlock: block },
      create: { chain, lastSyncedBlock: block },
    });
  }

  async isNonceProcessed(chain: string, nonce: bigint): Promise<boolean> {
    const record = await prisma.processedNonce.findUnique({
      where: { chain_nonce: { chain, nonce } },
    });
    return !!record;
  }

  async markNonceProcessed(chain: string, nonce: bigint, txHash: string): Promise<void> {
    await prisma.processedNonce.create({
      data: { chain, nonce, txHash },
    });
  }
}

export const syncRepository = new SyncRepository();
