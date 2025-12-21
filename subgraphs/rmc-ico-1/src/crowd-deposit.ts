import { BigInt } from "@graphprotocol/graph-ts";
import {
  Deposited,
  RoundStarted,
  RoundEnded,
} from "../generated/CrowdDeposit/CrowdDeposit";
import {
  Investment,
  Investor,
  Round,
  ICOGlobalStats,
} from "../generated/schema";

export function handleDeposited(event: Deposited): void {
  // Create Investment entity
  let id =
    event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let investment = new Investment(id);

  investment.investor = event.params.user;
  investment.usdcAmount = event.params.usdcAmount;
  investment.rmhAmount = event.params.rmhAmount;
  investment.round = event.params.round;
  investment.timestamp = event.block.timestamp;
  investment.blockNumber = event.block.number;
  investment.txHash = event.transaction.hash;
  investment.save();

  // Update Investor entity
  let investorId = event.params.user.toHexString();
  let investor = Investor.load(investorId);
  let isNewInvestor = false;

  if (investor == null) {
    isNewInvestor = true;
    investor = new Investor(investorId);
    investor.roundAAmount = BigInt.fromI32(0);
    investor.roundBAmount = BigInt.fromI32(0);
    investor.totalAmount = BigInt.fromI32(0);
    investor.totalRMH = BigInt.fromI32(0);
    investor.claimedRMH = BigInt.fromI32(0);
    investor.firstInvestAt = event.block.timestamp;
  }

  // Contract enum: None=0, A=1, B=2
  if (event.params.round == 1) {
    investor.roundAAmount = investor.roundAAmount.plus(event.params.usdcAmount);
  } else if (event.params.round == 2) {
    investor.roundBAmount = investor.roundBAmount.plus(event.params.usdcAmount);
  }
  investor.totalAmount = investor.totalAmount.plus(event.params.usdcAmount);
  investor.totalRMH = investor.totalRMH.plus(event.params.rmhAmount);
  investor.lastInvestAt = event.block.timestamp;
  investor.save();

  // Update Round entity (Contract enum: None=0, A=1, B=2)
  let roundId = event.params.round == 1 ? "roundA" : "roundB";
  let round = Round.load(roundId);
  if (round != null) {
    round.raised = round.raised.plus(event.params.usdcAmount);
    if (isNewInvestor) {
      round.investorCount += 1;
    }
    round.save();
  }

  // Update global stats
  let globalStats = getOrCreateGlobalStats();
  globalStats.totalRaised = globalStats.totalRaised.plus(
    event.params.usdcAmount
  );
  globalStats.totalRMHAllocated = globalStats.totalRMHAllocated.plus(
    event.params.rmhAmount
  );
  if (isNewInvestor) {
    globalStats.totalInvestors += 1;
  }
  globalStats.save();
}

export function handleRoundStarted(event: RoundStarted): void {
  // Contract enum: None=0, A=1, B=2
  let roundId = event.params.round == 1 ? "roundA" : "roundB";
  let round = Round.load(roundId);

  if (round == null) {
    round = new Round(roundId);
    round.number = event.params.round; // Use contract's round number directly (1=A, 2=B)
    round.raised = BigInt.fromI32(0);
    round.investorCount = 0;
  }

  round.target = event.params.cap;
  round.rate = event.params.rate;
  round.status = "ACTIVE";
  round.startedAt = event.block.timestamp;
  round.save();

  // Update global stats
  let globalStats = getOrCreateGlobalStats();
  globalStats.currentRound = event.params.round;
  globalStats.save();
}

export function handleRoundEnded(event: RoundEnded): void {
  // Contract enum: None=0, A=1, B=2
  let roundId = event.params.round == 1 ? "roundA" : "roundB";
  let round = Round.load(roundId);

  if (round != null) {
    round.status = "ENDED";
    round.raised = event.params.totalRaised;
    round.endedAt = event.block.timestamp;
    round.save();
  }
}

function getOrCreateGlobalStats(): ICOGlobalStats {
  let globalStats = ICOGlobalStats.load("global");
  if (globalStats == null) {
    globalStats = new ICOGlobalStats("global");
    globalStats.totalRaised = BigInt.fromI32(0);
    globalStats.totalInvestors = 0;
    globalStats.totalRMHAllocated = BigInt.fromI32(0);
    globalStats.currentRound = 0;
  }
  return globalStats;
}
