// reward-distributor.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 600;
const ERR_NOT_RESOLVED = 601;
const ERR_ALREADY_CLAIMED = 602;
const ERR_INSUFFICIENT_BALANCE = 603;
const ERR_LOCK_PERIOD_NOT_EXPIRED = 604;
const ERR_INVALID_AMOUNT = 605;
const ERR_INVALID_LOCK_PERIOD = 606;
const ERR_INVALID_COMPLAINT_ID = 607;
const ERR_REWARD_POOL_EMPTY = 608;
const ERR_INVALID_REWARD_BASE = 609;
const ERR_INVALID_SCALE_FACTOR = 610;
const ERR_INVALID_ADMIN = 611;
const ERR_INVALID_ECO_SCORE = 614;
const ERR_INVALID_REWARD_TIER = 615;
const ERR_MAX_STAKES_EXCEEDED = 616;
const ERR_PROPOSAL_NOT_FOUND = 620;
const ERR_VOTING_NOT_ACTIVE = 618;
const ERR_ALREADY_VOTED = 619;

interface Stake {
  amount: number;
  lockedUntil: number;
  tier: number;
}

interface Proposal {
  description: string;
  votesFor: number;
  votesAgainst: number;
  active: boolean;
  timestamp: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class RewardDistributorMock {
  state: {
    rewardBase: number;
    scaleFactor: number;
    adminPrincipal: string;
    rewardPool: number;
    maxStakes: number;
    governanceThreshold: number;
    nextProposalId: number;
    claims: Map<number, boolean>;
    stakes: Map<string, Stake>;
    proposals: Map<number, Proposal>;
    votes: Map<string, boolean>;
  } = {
    rewardBase: 100,
    scaleFactor: 100,
    adminPrincipal: "ST1ADMIN",
    rewardPool: 1000000,
    maxStakes: 1000,
    governanceThreshold: 50,
    nextProposalId: 0,
    claims: new Map(),
    stakes: new Map(),
    proposals: new Map(),
    votes: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  tokenBalances: Map<string, number> = new Map([["ST1TEST", 10000], ["contract", 1000000]]);
  complaints: Map<number, { owner: string }> = new Map();
  reports: Map<number, { ecoScore: number }> = new Map();
  resolutions: Map<number, boolean> = new Map();

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      rewardBase: 100,
      scaleFactor: 100,
      adminPrincipal: "ST1ADMIN",
      rewardPool: 1000000,
      maxStakes: 1000,
      governanceThreshold: 50,
      nextProposalId: 0,
      claims: new Map(),
      stakes: new Map(),
      proposals: new Map(),
      votes: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.tokenBalances = new Map([["ST1TEST", 10000], ["contract", 1000000]]);
    this.complaints = new Map();
    this.reports = new Map();
    this.resolutions = new Map();
  }

  getRewardBase(): Result<number> {
    return { ok: true, value: this.state.rewardBase };
  }

  getScaleFactor(): Result<number> {
    return { ok: true, value: this.state.scaleFactor };
  }

  getAdminPrincipal(): Result<string> {
    return { ok: true, value: this.state.adminPrincipal };
  }

  getRewardPool(): Result<number> {
    return { ok: true, value: this.state.rewardPool };
  }

  getStake(account: string): Result<Stake | undefined> {
    return { ok: true, value: this.state.stakes.get(account) };
  }

  getClaimStatus(complaintId: number): Result<boolean> {
    return { ok: true, value: this.state.claims.get(complaintId) ?? false };
  }

  getProposal(proposalId: number): Result<Proposal | undefined> {
    return { ok: true, value: this.state.proposals.get(proposalId) };
  }

  hasVoted(proposalId: number, voter: string): Result<boolean> {
    const key = `${proposalId}-${voter}`;
    return { ok: true, value: this.state.votes.get(key) ?? false };
  }

  setRewardBase(newBase: number): Result<boolean> {
    if (this.caller !== this.state.adminPrincipal) return { ok: false, value: false };
    if (newBase <= 0) return { ok: false, value: false };
    this.state.rewardBase = newBase;
    return { ok: true, value: true };
  }

  setScaleFactor(newFactor: number): Result<boolean> {
    if (this.caller !== this.state.adminPrincipal) return { ok: false, value: false };
    if (newFactor <= 0) return { ok: false, value: false };
    this.state.scaleFactor = newFactor;
    return { ok: true, value: true };
  }

  fundRewardPool(amount: number): Result<boolean> {
    if (amount <= 0) return { ok: false, value: false };
    const balance = this.tokenBalances.get(this.caller) ?? 0;
    if (balance < amount) return { ok: false, value: false };
    this.tokenBalances.set(this.caller, balance - amount);
    this.tokenBalances.set("contract", (this.tokenBalances.get("contract") ?? 0) + amount);
    this.state.rewardPool += amount;
    return { ok: true, value: true };
  }

  setMaxStakes(newMax: number): Result<boolean> {
    if (this.caller !== this.state.adminPrincipal) return { ok: false, value: false };
    if (newMax <= 0) return { ok: false, value: false };
    this.state.maxStakes = newMax;
    return { ok: true, value: true };
  }

  createProposal(description: string): Result<number> {
    if (this.caller !== this.state.adminPrincipal) return { ok: false, value: 0 };
    const id = this.state.nextProposalId;
    this.state.proposals.set(id, {
      description,
      votesFor: 0,
      votesAgainst: 0,
      active: true,
      timestamp: this.blockHeight,
    });
    this.state.nextProposalId++;
    return { ok: true, value: id };
  }

  voteOnProposal(proposalId: number, voteFor: boolean): Result<boolean> {
    const proposal = this.state.proposals.get(proposalId);
    if (!proposal) return { ok: false, value: false };
    if (!proposal.active) return { ok: false, value: false };
    const stake = this.state.stakes.get(this.caller);
    if (!stake) return { ok: false, value: false };
    const key = `${proposalId}-${this.caller}`;
    if (this.state.votes.get(key)) return { ok: false, value: false };
    this.state.votes.set(key, true);
    if (voteFor) {
      proposal.votesFor += stake.amount;
    } else {
      proposal.votesAgainst += stake.amount;
    }
    this.state.proposals.set(proposalId, proposal);
    return { ok: true, value: true };
  }

  endProposal(proposalId: number): Result<boolean> {
    if (this.caller !== this.state.adminPrincipal) return { ok: false, value: false };
    const proposal = this.state.proposals.get(proposalId);
    if (!proposal) return { ok: false, value: false };
    if (!proposal.active) return { ok: false, value: false };
    proposal.active = false;
    this.state.proposals.set(proposalId, proposal);
    return { ok: true, value: proposal.votesFor > proposal.votesAgainst };
  }

  claimReward(complaintId: number): Result<number> {
    if (complaintId <= 0) return { ok: false, value: ERR_INVALID_COMPLAINT_ID };
    const report = this.reports.get(complaintId);
    if (!report) return { ok: false, value: ERR_NOT_RESOLVED };
    const resolved = this.resolutions.get(complaintId) ?? false;
    if (!resolved) return { ok: false, value: ERR_NOT_RESOLVED };
    const claimed = this.state.claims.get(complaintId) ?? false;
    if (claimed) return { ok: false, value: ERR_ALREADY_CLAIMED };
    const complaint = this.complaints.get(complaintId);
    if (!complaint || complaint.owner !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (report.ecoScore < 0 || report.ecoScore > 100) return { ok: false, value: ERR_INVALID_ECO_SCORE };
    const reward = Math.floor((this.state.rewardBase * (report.ecoScore * this.state.scaleFactor) / 10000));
    const finalReward = reward > 0 ? reward : 1;
    if (this.state.rewardPool < finalReward) return { ok: false, value: ERR_REWARD_POOL_EMPTY };
    this.tokenBalances.set(this.caller, (this.tokenBalances.get(this.caller) ?? 0) + finalReward);
    this.tokenBalances.set("contract", (this.tokenBalances.get("contract") ?? 0) - finalReward);
    this.state.rewardPool -= finalReward;
    this.state.claims.set(complaintId, true);
    return { ok: true, value: finalReward };
  }

  stake(amount: number, lockPeriod: number): Result<boolean> {
    if (amount <= 0) return { ok: false, value: false };
    if (lockPeriod < 1 || lockPeriod > 365) return { ok: false, value: false };
    const balance = this.tokenBalances.get(this.caller) ?? 0;
    if (balance < amount) return { ok: false, value: false };
    let tier = 1;
    if (amount >= 10000) tier = 5;
    else if (amount >= 5000) tier = 4;
    else if (amount >= 1000) tier = 3;
    else if (amount >= 500) tier = 2;
    if (tier < 1 || tier > 5) return { ok: false, value: false };
    this.tokenBalances.set(this.caller, balance - amount);
    this.tokenBalances.set("contract", (this.tokenBalances.get("contract") ?? 0) + amount);
    const currentStake = this.state.stakes.get(this.caller) ?? { amount: 0, lockedUntil: 0, tier: 0 };
    this.state.stakes.set(this.caller, {
      amount: currentStake.amount + amount,
      lockedUntil: this.blockHeight + lockPeriod,
      tier,
    });
    return { ok: true, value: true };
  }

  unstake(): Result<boolean> {
    const stake = this.state.stakes.get(this.caller);
    if (!stake) return { ok: false, value: false };
    if (this.blockHeight < stake.lockedUntil) return { ok: false, value: false };
    this.tokenBalances.set(this.caller, (this.tokenBalances.get(this.caller) ?? 0) + stake.amount);
    this.tokenBalances.set("contract", (this.tokenBalances.get("contract") ?? 0) - stake.amount);
    this.state.stakes.delete(this.caller);
    return { ok: true, value: true };
  }

  mockGetComplaint(id: number): { owner: string } | undefined {
    return this.complaints.get(id);
  }

  mockGetReport(id: number): { ecoScore: number } | undefined {
    return this.reports.get(id);
  }

  mockIsResolved(id: number): boolean {
    return this.resolutions.get(id) ?? false;
  }

  mockGetBalance(account: string): number {
    return this.tokenBalances.get(account) ?? 0;
  }

  mockTransfer(amount: number, from: string, to: string): Result<boolean> {
    const fromBal = this.tokenBalances.get(from) ?? 0;
    if (fromBal < amount) return { ok: false, value: false };
    this.tokenBalances.set(from, fromBal - amount);
    this.tokenBalances.set(to, (this.tokenBalances.get(to) ?? 0) + amount);
    return { ok: true, value: true };
  }
}

describe("RewardDistributor", () => {
  let contract: RewardDistributorMock;

  beforeEach(() => {
    contract = new RewardDistributorMock();
    contract.reset();
  });

  it("sets reward base successfully as admin", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setRewardBase(200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.rewardBase).toBe(200);
  });

  it("rejects set reward base as non-admin", () => {
    const result = contract.setRewardBase(200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("funds reward pool successfully", () => {
    const initialPool = contract.state.rewardPool;
    const result = contract.fundRewardPool(500);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.rewardPool).toBe(initialPool + 500);
    expect(contract.tokenBalances.get("ST1TEST")).toBe(10000 - 500);
    expect(contract.tokenBalances.get("contract")).toBe(1000000 + 500);
  });

  it("rejects funding with invalid amount", () => {
    const result = contract.fundRewardPool(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("creates proposal successfully as admin", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.createProposal("Test Proposal");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const proposal = contract.state.proposals.get(0);
    expect(proposal?.description).toBe("Test Proposal");
    expect(proposal?.active).toBe(true);
  });

  it("rejects create proposal as non-admin", () => {
    const result = contract.createProposal("Test Proposal");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(0);
  });

  it("votes on proposal successfully", () => {
    contract.caller = "ST1ADMIN";
    contract.createProposal("Test Proposal");
    contract.caller = "ST1TEST";
    contract.stake(1000, 30);
    const result = contract.voteOnProposal(0, true);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const proposal = contract.state.proposals.get(0);
    expect(proposal?.votesFor).toBe(1000);
  });

  it("rejects vote without stake", () => {
    contract.caller = "ST1ADMIN";
    contract.createProposal("Test Proposal");
    contract.caller = "ST1TEST";
    const result = contract.voteOnProposal(0, true);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("ends proposal successfully", () => {
    contract.caller = "ST1ADMIN";
    contract.createProposal("Test Proposal");
    contract.caller = "ST1TEST";
    contract.stake(1000, 30);
    contract.voteOnProposal(0, true);
    contract.caller = "ST1ADMIN";
    const result = contract.endProposal(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const proposal = contract.state.proposals.get(0);
    expect(proposal?.active).toBe(false);
  });

  it("claims reward successfully", () => {
    const id = 1;
    contract.complaints.set(id, { owner: "ST1TEST" });
    contract.reports.set(id, { ecoScore: 80 });
    contract.resolutions.set(id, true);
    const result = contract.claimReward(id);
    expect(result.ok).toBe(true);
    const expectedReward = Math.floor((100 * (80 * 100) / 10000));
    expect(result.value).toBe(expectedReward);
    expect(contract.state.claims.get(id)).toBe(true);
    expect(contract.state.rewardPool).toBe(1000000 - expectedReward);
    expect(contract.tokenBalances.get("ST1TEST")).toBe(10000 + expectedReward);
    expect(contract.tokenBalances.get("contract")).toBe(1000000 - expectedReward);
  });

  it("rejects claim for unresolved complaint", () => {
    const id = 1;
    contract.complaints.set(id, { owner: "ST1TEST" });
    contract.reports.set(id, { ecoScore: 80 });
    const result = contract.claimReward(id);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_RESOLVED);
  });

  it("stakes successfully", () => {
    const result = contract.stake(500, 30);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const stake = contract.state.stakes.get("ST1TEST");
    expect(stake?.amount).toBe(500);
    expect(stake?.lockedUntil).toBe(30);
    expect(stake?.tier).toBe(2);
    expect(contract.tokenBalances.get("ST1TEST")).toBe(10000 - 500);
    expect(contract.tokenBalances.get("contract")).toBe(1000000 + 500);
  });

  it("rejects stake with invalid lock period", () => {
    const result = contract.stake(500, 0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("unstakes successfully after lock period", () => {
    contract.stake(500, 30);
    contract.blockHeight = 30;
    const result = contract.unstake();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.stakes.has("ST1TEST")).toBe(false);
    expect(contract.tokenBalances.get("ST1TEST")).toBe(10000);
    expect(contract.tokenBalances.get("contract")).toBe(1000000);
  });

  it("rejects unstake before lock period", () => {
    contract.stake(500, 30);
    contract.blockHeight = 29;
    const result = contract.unstake();
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("gets stake with Clarity type", () => {
    const amount = uintCV(100);
    expect(amount.value).toEqual(BigInt(100));
  });
});