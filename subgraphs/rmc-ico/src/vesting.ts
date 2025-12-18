import { BigInt, Address } from "@graphprotocol/graph-ts";
import {
  AllocationSet,
  AllocationIncreased as InvestorAllocationIncreased,
  Claimed as InvestorClaimed,
} from "../generated/RMHInvestorVesting/RMHInvestorVesting";
import { Claimed as TeamClaimed } from "../generated/RMHTeamVesting/RMHTeamVesting";
import {
  VestingClaim,
  VestingBeneficiary,
  VestingStats,
  Investor,
  RMHHolder,
  RMHGlobalStats,
} from "../generated/schema";

// Investor Vesting handlers
export function handleAllocationSet(event: AllocationSet): void {
  let beneficiaryId =
    event.params.investor.toHexString() + "-" + "INVESTOR";
  let beneficiary = VestingBeneficiary.load(beneficiaryId);

  if (beneficiary == null) {
    beneficiary = new VestingBeneficiary(beneficiaryId);
    beneficiary.beneficiary = event.params.investor;
    beneficiary.vestingType = "INVESTOR";
    beneficiary.claimedAmount = BigInt.fromI32(0);
    beneficiary.addedAt = event.block.timestamp;
  }

  beneficiary.totalAmount = event.params.amount;
  beneficiary.remainingAmount = event.params.amount.minus(
    beneficiary.claimedAmount
  );
  beneficiary.save();

  // Update vesting stats
  updateVestingStats("INVESTOR", event.params.amount, BigInt.fromI32(0));

  // Update RMH holder locked balance
  updateHolderLockedBalance(event.params.investor, event.params.amount);

  // Update global locked amount
  updateGlobalLocked(event.params.amount, BigInt.fromI32(0));
}

export function handleAllocationIncreased(
  event: InvestorAllocationIncreased
): void {
  let beneficiaryId =
    event.params.investor.toHexString() + "-" + "INVESTOR";
  let beneficiary = VestingBeneficiary.load(beneficiaryId);

  if (beneficiary != null) {
    beneficiary.totalAmount = event.params.newTotal;
    beneficiary.remainingAmount = event.params.newTotal.minus(
      beneficiary.claimedAmount
    );
    beneficiary.save();
  }

  // Update vesting stats
  updateVestingStats("INVESTOR", event.params.addedAmount, BigInt.fromI32(0));

  // Update locked amounts
  updateHolderLockedBalance(event.params.investor, event.params.addedAmount);
  updateGlobalLocked(event.params.addedAmount, BigInt.fromI32(0));
}

export function handleInvestorClaimed(event: InvestorClaimed): void {
  // Create claim record
  let claimId =
    event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let claim = new VestingClaim(claimId);

  claim.beneficiary = event.params.investor;
  claim.amount = event.params.amount;
  claim.vestingType = "INVESTOR";
  claim.timestamp = event.block.timestamp;
  claim.txHash = event.transaction.hash;
  claim.save();

  // Update beneficiary
  let beneficiaryId =
    event.params.investor.toHexString() + "-" + "INVESTOR";
  let beneficiary = VestingBeneficiary.load(beneficiaryId);

  if (beneficiary != null) {
    beneficiary.claimedAmount = beneficiary.claimedAmount.plus(
      event.params.amount
    );
    beneficiary.remainingAmount = beneficiary.totalAmount.minus(
      beneficiary.claimedAmount
    );
    beneficiary.save();
  }

  // Update investor entity
  let investorId = event.params.investor.toHexString();
  let investor = Investor.load(investorId);
  if (investor != null) {
    investor.claimedRMH = investor.claimedRMH.plus(event.params.amount);
    investor.save();
  }

  // Update vesting stats
  updateVestingStats("INVESTOR", BigInt.fromI32(0), event.params.amount);

  // Update locked amounts (decrease)
  let negativeAmount = BigInt.fromI32(0).minus(event.params.amount);
  updateHolderLockedBalance(event.params.investor, negativeAmount);
  updateGlobalLocked(BigInt.fromI32(0), event.params.amount);
}

// Team Vesting handler (different signature - includes category)
export function handleTeamClaimed(event: TeamClaimed): void {
  // Map category index to VestingType
  let vestingType = mapCategoryToVestingType(event.params.category);

  // Create claim record
  let claimId =
    event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let claim = new VestingClaim(claimId);

  claim.beneficiary = event.params.beneficiary;
  claim.amount = event.params.amount;
  claim.vestingType = vestingType;
  claim.timestamp = event.block.timestamp;
  claim.txHash = event.transaction.hash;
  claim.save();

  // Update beneficiary
  let beneficiaryId =
    event.params.beneficiary.toHexString() + "-" + vestingType;
  let beneficiary = VestingBeneficiary.load(beneficiaryId);

  if (beneficiary != null) {
    beneficiary.claimedAmount = beneficiary.claimedAmount.plus(
      event.params.amount
    );
    beneficiary.remainingAmount = beneficiary.totalAmount.minus(
      beneficiary.claimedAmount
    );
    beneficiary.save();
  }

  // Update vesting stats
  updateVestingStats(vestingType, BigInt.fromI32(0), event.params.amount);

  // Update locked amounts
  let negativeAmount = BigInt.fromI32(0).minus(event.params.amount);
  updateHolderLockedBalance(event.params.beneficiary, negativeAmount);
  updateGlobalLocked(BigInt.fromI32(0), event.params.amount);
}

function mapCategoryToVestingType(category: i32): string {
  if (category == 0) return "DEVELOPER";
  if (category == 1) return "CREATOR";
  if (category == 2) return "COMMUNITY";
  if (category == 3) return "OPERATION";
  if (category == 4) return "RESERVE";
  return "INVESTOR"; // fallback
}

function updateVestingStats(
  vestingType: string,
  addedAmount: BigInt,
  releasedAmount: BigInt
): void {
  let stats = VestingStats.load(vestingType);

  if (stats == null) {
    stats = new VestingStats(vestingType);
    stats.totalAmount = BigInt.fromI32(0);
    stats.releasedAmount = BigInt.fromI32(0);
    stats.beneficiaryCount = 0;
  }

  stats.totalAmount = stats.totalAmount.plus(addedAmount);
  stats.releasedAmount = stats.releasedAmount.plus(releasedAmount);
  stats.save();
}

function updateHolderLockedBalance(address: Address, amount: BigInt): void {
  let holderId = address.toHexString();
  let holder = RMHHolder.load(holderId);

  if (holder != null) {
    holder.lockedBalance = holder.lockedBalance.plus(amount);
    if (holder.lockedBalance.lt(BigInt.fromI32(0))) {
      holder.lockedBalance = BigInt.fromI32(0);
    }
    holder.save();
  }
}

function updateGlobalLocked(added: BigInt, released: BigInt): void {
  let globalStats = RMHGlobalStats.load("global");
  if (globalStats != null) {
    globalStats.totalLocked = globalStats.totalLocked.plus(added).minus(released);
    if (globalStats.totalLocked.lt(BigInt.fromI32(0))) {
      globalStats.totalLocked = BigInt.fromI32(0);
    }
    globalStats.circulatingSupply = globalStats.totalSupply.minus(
      globalStats.totalLocked
    );
    globalStats.save();
  }
}
