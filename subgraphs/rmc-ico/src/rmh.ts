import { BigInt, Address } from "@graphprotocol/graph-ts";
import {
  Transfer,
  DelegateChanged,
  DelegateVotesChanged,
} from "../generated/RMH/RMH";
import { RMHHolder, RMHTransfer, RMHGlobalStats } from "../generated/schema";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function handleRMHTransfer(event: Transfer): void {
  // Create transfer record
  let id =
    event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let transfer = new RMHTransfer(id);

  transfer.from = event.params.from;
  transfer.to = event.params.to;
  transfer.amount = event.params.value;
  transfer.timestamp = event.block.timestamp;
  transfer.txHash = event.transaction.hash;
  transfer.save();

  // Update global stats
  let globalStats = getOrCreateGlobalStats();
  globalStats.transferCount += 1;

  // Handle mint (from zero address)
  if (event.params.from.toHexString() == ZERO_ADDRESS) {
    globalStats.totalSupply = globalStats.totalSupply.plus(event.params.value);
    globalStats.circulatingSupply = globalStats.circulatingSupply.plus(
      event.params.value
    );
  }

  // Handle burn (to zero address)
  if (event.params.to.toHexString() == ZERO_ADDRESS) {
    globalStats.totalSupply = globalStats.totalSupply.minus(event.params.value);
    globalStats.circulatingSupply = globalStats.circulatingSupply.minus(
      event.params.value
    );
  }

  // Update sender balance (if not mint)
  if (event.params.from.toHexString() != ZERO_ADDRESS) {
    let fromHolder = getOrCreateHolder(event.params.from, event.block.timestamp);
    fromHolder.balance = fromHolder.balance.minus(event.params.value);
    fromHolder.lastUpdatedAt = event.block.timestamp;

    // Check if holder balance is now zero
    if (fromHolder.balance.equals(BigInt.fromI32(0))) {
      globalStats.holderCount -= 1;
    }
    fromHolder.save();
  }

  // Update receiver balance (if not burn)
  if (event.params.to.toHexString() != ZERO_ADDRESS) {
    let toHolder = getOrCreateHolder(event.params.to, event.block.timestamp);
    let wasZeroBalance = toHolder.balance.equals(BigInt.fromI32(0));

    toHolder.balance = toHolder.balance.plus(event.params.value);
    toHolder.lastUpdatedAt = event.block.timestamp;

    // Check if this is a new holder
    if (wasZeroBalance && toHolder.balance.gt(BigInt.fromI32(0))) {
      globalStats.holderCount += 1;
    }
    toHolder.save();
  }

  globalStats.save();
}

export function handleDelegateChanged(event: DelegateChanged): void {
  let holderId = event.params.delegator.toHexString();
  let holder = RMHHolder.load(holderId);

  if (holder != null) {
    holder.delegateTo = event.params.toDelegate;
    holder.lastUpdatedAt = event.block.timestamp;
    holder.save();
  }
}

export function handleDelegateVotesChanged(event: DelegateVotesChanged): void {
  let holderId = event.params.delegate.toHexString();
  let holder = RMHHolder.load(holderId);

  if (holder != null) {
    holder.votingPower = event.params.newBalance;
    holder.lastUpdatedAt = event.block.timestamp;
    holder.save();
  }
}

function getOrCreateHolder(address: Address, timestamp: BigInt): RMHHolder {
  let holderId = address.toHexString();
  let holder = RMHHolder.load(holderId);

  if (holder == null) {
    holder = new RMHHolder(holderId);
    holder.balance = BigInt.fromI32(0);
    holder.lockedBalance = BigInt.fromI32(0);
    holder.claimedAmount = BigInt.fromI32(0);
    holder.votingPower = BigInt.fromI32(0);
    holder.delegateTo = null;
    holder.firstHeldAt = timestamp;
    holder.lastUpdatedAt = timestamp;
  }

  return holder;
}

function getOrCreateGlobalStats(): RMHGlobalStats {
  let globalStats = RMHGlobalStats.load("global");
  if (globalStats == null) {
    globalStats = new RMHGlobalStats("global");
    globalStats.totalSupply = BigInt.fromI32(0);
    globalStats.circulatingSupply = BigInt.fromI32(0);
    globalStats.totalLocked = BigInt.fromI32(0);
    globalStats.holderCount = 0;
    globalStats.transferCount = 0;
  }
  return globalStats;
}
