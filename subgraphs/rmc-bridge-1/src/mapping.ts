import { BigInt, Bytes } from "@graphprotocol/graph-ts";
import {
  Deposited,
  WithdrawalProcessed,
  DepositMarkedProcessed,
} from "../generated/ArbUsdcVault/ArbUsdcVault";
import {
  Deposit,
  Withdrawal,
  UserBridgeStats,
  BridgeGlobalStats,
  DailySnapshot,
} from "../generated/schema";

// Seconds per day
const SECONDS_PER_DAY: i64 = 86400;

export function handleDeposited(event: Deposited): void {
  // Create Deposit entity
  let id =
    event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let deposit = new Deposit(id);

  deposit.user = event.params.depositor;
  deposit.amount = event.params.netAmount;
  deposit.fee = event.params.fee;
  deposit.nonce = event.params.nonce;
  deposit.timestamp = event.params.timestamp;
  deposit.blockNumber = event.block.number;
  deposit.txHash = event.transaction.hash;
  deposit.status = "PENDING";
  deposit.save();

  // Update user stats
  let userId = event.params.depositor.toHexString();
  let userStats = UserBridgeStats.load(userId);
  let isNewUser = false;

  if (userStats == null) {
    isNewUser = true;
    userStats = new UserBridgeStats(userId);
    userStats.totalDeposits = 0;
    userStats.totalDepositAmount = BigInt.fromI32(0);
    userStats.totalWithdrawals = 0;
    userStats.totalWithdrawalAmount = BigInt.fromI32(0);
    userStats.firstUsedAt = event.params.timestamp;
  }
  userStats.totalDeposits += 1;
  userStats.totalDepositAmount = userStats.totalDepositAmount.plus(
    event.params.netAmount
  );
  userStats.lastUsedAt = event.params.timestamp;
  userStats.save();

  // Update global stats
  let globalStats = getOrCreateGlobalStats();
  globalStats.totalDeposits += 1;
  globalStats.totalDepositAmount = globalStats.totalDepositAmount.plus(
    event.params.netAmount
  );
  globalStats.pendingDeposits += 1;
  if (isNewUser) {
    globalStats.uniqueUsers += 1;
  }
  globalStats.save();

  // Update daily snapshot
  updateDailySnapshot(
    event.params.timestamp,
    event.params.depositor,
    event.params.netAmount,
    BigInt.fromI32(0), // withdrawal amount is 0
    true // is deposit
  );
}

export function handleWithdrawalProcessed(event: WithdrawalProcessed): void {
  // Create Withdrawal entity
  let id =
    event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let withdrawal = new Withdrawal(id);

  withdrawal.user = event.params.recipient;
  withdrawal.amount = event.params.amount;
  withdrawal.rmcTxHash = event.params.rmcTxHash;
  withdrawal.rmcNonce = event.params.rmcNonce;
  withdrawal.timestamp = event.block.timestamp;
  withdrawal.blockNumber = event.block.number;
  withdrawal.txHash = event.transaction.hash;
  withdrawal.save();

  // Update user stats
  let userId = event.params.recipient.toHexString();
  let userStats = UserBridgeStats.load(userId);
  let isNewUser = false;

  if (userStats == null) {
    isNewUser = true;
    userStats = new UserBridgeStats(userId);
    userStats.totalDeposits = 0;
    userStats.totalDepositAmount = BigInt.fromI32(0);
    userStats.totalWithdrawals = 0;
    userStats.totalWithdrawalAmount = BigInt.fromI32(0);
    userStats.firstUsedAt = event.block.timestamp;
  }
  userStats.totalWithdrawals += 1;
  userStats.totalWithdrawalAmount = userStats.totalWithdrawalAmount.plus(
    event.params.amount
  );
  userStats.lastUsedAt = event.block.timestamp;
  userStats.save();

  // Update global stats
  let globalStats = getOrCreateGlobalStats();
  globalStats.totalWithdrawals += 1;
  globalStats.totalWithdrawalAmount = globalStats.totalWithdrawalAmount.plus(
    event.params.amount
  );
  if (isNewUser) {
    globalStats.uniqueUsers += 1;
  }
  globalStats.save();

  // Update daily snapshot
  updateDailySnapshot(
    event.block.timestamp,
    event.params.recipient,
    BigInt.fromI32(0), // deposit amount is 0
    event.params.amount,
    false // is withdrawal
  );
}

export function handleDepositMarkedProcessed(
  event: DepositMarkedProcessed
): void {
  // Find and update the deposit by nonce
  // Note: In Graph, we can't query by non-ID fields directly in mappings
  // We need to maintain a nonce-to-id mapping or use the nonce as part of ID

  // Update global stats - decrement pending count
  let globalStats = getOrCreateGlobalStats();
  if (globalStats.pendingDeposits > 0) {
    globalStats.pendingDeposits -= 1;
  }
  globalStats.save();

  // For a more complete solution, we'd need to create a NonceToDeposit helper entity
  // that maps nonces to deposit IDs, allowing us to update the specific deposit's status
}

function getOrCreateGlobalStats(): BridgeGlobalStats {
  let globalStats = BridgeGlobalStats.load("global");
  if (globalStats == null) {
    globalStats = new BridgeGlobalStats("global");
    globalStats.totalDeposits = 0;
    globalStats.totalDepositAmount = BigInt.fromI32(0);
    globalStats.totalWithdrawals = 0;
    globalStats.totalWithdrawalAmount = BigInt.fromI32(0);
    globalStats.uniqueUsers = 0;
    globalStats.pendingDeposits = 0;
  }
  return globalStats;
}

/**
 * Get day ID string from timestamp (simplified - just use day number from epoch)
 * Format: "day-XXXXX" where XXXXX is days since epoch
 */
function getDayId(timestamp: BigInt): string {
  // Calculate day number from epoch
  let dayNumber = timestamp.toI64() / SECONDS_PER_DAY;
  return "day-" + dayNumber.toString();
}

/**
 * Update daily snapshot with deposit or withdrawal
 */
function updateDailySnapshot(
  timestamp: BigInt,
  user: Bytes,
  depositAmount: BigInt,
  withdrawalAmount: BigInt,
  isDeposit: boolean
): void {
  let dayId = getDayId(timestamp);
  let dayTimestamp = BigInt.fromI64(timestamp.toI64() / SECONDS_PER_DAY * SECONDS_PER_DAY);

  let snapshot = DailySnapshot.load(dayId);

  if (snapshot == null) {
    snapshot = new DailySnapshot(dayId);
    snapshot.date = dayTimestamp;
    snapshot.depositCount = 0;
    snapshot.depositAmount = BigInt.fromI32(0);
    snapshot.withdrawalCount = 0;
    snapshot.withdrawalAmount = BigInt.fromI32(0);
    snapshot.uniqueUsers = 0;
    snapshot.activeUsers = [];
    snapshot.createdAt = timestamp;
  }

  // Update counts and amounts
  if (isDeposit) {
    snapshot.depositCount += 1;
    snapshot.depositAmount = snapshot.depositAmount.plus(depositAmount);
  } else {
    snapshot.withdrawalCount += 1;
    snapshot.withdrawalAmount = snapshot.withdrawalAmount.plus(withdrawalAmount);
  }

  // Track unique users for the day
  let userHex = user.toHexString();
  let activeUsers = snapshot.activeUsers;
  let isNewUserToday = true;

  for (let i = 0; i < activeUsers.length; i++) {
    if (activeUsers[i].toHexString() == userHex) {
      isNewUserToday = false;
      break;
    }
  }

  if (isNewUserToday) {
    activeUsers.push(user);
    snapshot.activeUsers = activeUsers;
    snapshot.uniqueUsers += 1;
  }

  snapshot.updatedAt = timestamp;
  snapshot.save();
}
