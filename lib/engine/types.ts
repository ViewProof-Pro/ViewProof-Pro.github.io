/**
 * ViewProof domain model.
 *
 * All money is stored as integer micro-USDT (1 USDT = 1_000_000 µ) so that
 * rewards like 0.02 USDT never suffer floating-point drift.
 */

export type Micro = number;

export type Role = "USER" | "ADVERTISER" | "ADMIN";
export type UserStatus = "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "BANNED";
export type KycStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";
export type Network = "TRC-20" | "BEP-20" | "ERC-20";
export const NETWORKS: Network[] = ["TRC-20", "BEP-20", "ERC-20"];

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  username: string;
  role: Role;
  status: UserStatus;
  passwordHash: string;
  passwordSalt: string;
  emailVerified: boolean;
  otp?: { code: string; expiresAt: number; attempts: number };
  failedLogins: number;
  lockedUntil?: number;
  referralCode: string;
  referredBy?: string;
  tierId: string;
  tierExpiresAt?: number;
  kycStatus: KycStatus;
  deviceFingerprint?: string;
  createdAt: number;
  lastLoginAt?: number;
  /** Bumped to sign out every device (password change/reset, "log out everywhere"). */
  sessionEpoch?: number;
  /** Small square image as a data: URL (resized in the browser, ≤ 40 KB). */
  avatar?: string;
  /** Password-reset code (shown on screen in the demo, emailed in production). */
  reset?: { code: string; expiresAt: number; attempts: number };
  /** Consecutive days with at least one verified view. `lastDay` is a start-of-day timestamp. */
  streak?: { days: number; lastDay: number; best: number };
}

export interface Tier {
  id: string;
  name: string;
  priceMicro: Micro;
  durationDays: number; // 0 = lifetime
  dailyAdLimit: number;
  withdrawalFeePercent: number;
  features: string[];
  isDefault: boolean;
  active: boolean;
}

export type CampaignStatus = "PENDING_REVIEW" | "ACTIVE" | "PAUSED" | "COMPLETED" | "REJECTED" | "CANCELLED";

export interface Campaign {
  id: string;
  advertiserId: string;
  title: string;
  headline: string;
  body: string;
  targetUrl: string;
  brandColor: string;
  youtubeId?: string;
  durationSeconds: number;
  cpvMicro: Micro;
  budgetMicro: Micro;
  spentMicro: Micro;
  validViews: number;
  invalidViews: number;
  status: CampaignStatus;
  rejectionReason?: string;
  createdAt: number;
}

export type ViewStatus = "STARTED" | "COMPLETED" | "INVALID" | "EXPIRED";

export interface ViewSession {
  id: string;
  token: string;
  userId: string;
  campaignId: string;
  durationSeconds: number;
  rewardMicro: Micro;
  status: ViewStatus;
  startedAt: number;
  expiresAt: number;
  completedAt?: number;
  visibleSeconds?: number;
  hiddenSeconds?: number;
  invalidReasons?: string[];
}

export type RewardKind = "VIEW" | "REFERRAL_L1" | "REFERRAL_L2" | "STREAK_BONUS";
export type RewardStatus = "PENDING" | "RELEASED" | "CANCELLED";

export interface Reward {
  id: string;
  userId: string;
  kind: RewardKind;
  amountMicro: Micro;
  sessionId: string;
  campaignId: string;
  sourceUserId: string;
  releaseAt: number;
  status: RewardStatus;
  createdAt: number;
}

/** Ledger buckets inside one account. */
export type Bucket = "available" | "pending" | "locked" | "adBalance";

/**
 * Accounts:
 *  user:<id>          – viewer rewards & advertiser balance
 *  campaign:<id>      – escrowed campaign budget
 *  platform:revenue   – platform share of CPV + tier sales
 *  platform:fees      – withdrawal fees
 *  external:chain     – the outside world (deposits in / payouts out)
 */
export interface Posting {
  account: string;
  bucket: Bucket;
  delta: Micro;
}

export type LedgerType =
  | "ADVERTISER_DEPOSIT"
  | "CAMPAIGN_FUNDED"
  | "CAMPAIGN_REFUND"
  | "AD_VIEW_REWARD"
  | "REWARD_RELEASED"
  | "REWARD_CANCELLED"
  | "WITHDRAWAL_REQUESTED"
  | "WITHDRAWAL_COMPLETED"
  | "WITHDRAWAL_REJECTED"
  | "TIER_PURCHASE"
  | "STREAK_BONUS"
  | "ADMIN_ADJUSTMENT";

export interface LedgerEntry {
  seq: number;
  id: string;
  type: LedgerType;
  postings: Posting[];
  description: string;
  ref?: string;
  createdAt: number;
  prevHash: string;
  hash: string;
}

export type DepositStatus = "AWAITING_TX" | "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export interface Deposit {
  id: string;
  advertiserId: string;
  network: Network;
  amountMicro: Micro;
  platformAddress: string;
  txHash?: string;
  status: DepositStatus;
  expiresAt: number;
  adminNote?: string;
  createdAt: number;
}

export type WithdrawalStatus = "PENDING" | "COMPLETED" | "REJECTED";

export interface Withdrawal {
  id: string;
  userId: string;
  network: Network;
  address: string;
  amountMicro: Micro;
  feeMicro: Micro;
  netMicro: Micro;
  status: WithdrawalStatus;
  txHash?: string;
  adminNote?: string;
  createdAt: number;
  processedAt?: number;
}

export interface KycSubmission {
  id: string;
  userId: string;
  legalName: string;
  country: string;
  documentType: "NATIONAL_ID" | "PASSPORT" | "DRIVING_LICENCE";
  documentLast4: string;
  documentHash: string;
  status: KycStatus;
  reviewNote?: string;
  createdAt: number;
  reviewedAt?: number;
}

export type FraudKind = "VELOCITY" | "SHARED_DEVICE" | "INVALID_VIEW_STREAK";

export interface FraudFlag {
  id: string;
  userId: string;
  kind: FraudKind;
  riskScore: number;
  detail: string;
  status: "OPEN" | "DISMISSED" | "CONFIRMED";
  createdAt: number;
}

export interface Notification {
  id: string;
  userId: string;
  kind: "INFO" | "SUCCESS" | "WARNING" | "ALERT" | "TRANSACTION" | "INBOX";
  title: string;
  body: string;
  read: boolean;
  createdAt: number;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  target?: string;
  detail?: string;
  createdAt: number;
}

export interface Settings {
  userRewardPercent: number;
  level1Percent: number;
  level2Percent: number;
  reviewWindowHours: number;
  minWithdrawalUsdt: number;
  minCpvUsdt: number;
  minDurationSeconds: number;
  maxDurationSeconds: number;
  campaignsRequireReview: boolean;
  solvencyBreaker: boolean;
  depositAddresses: Record<Network, string>;
  /** Bonus paid from platform revenue when a viewer's daily streak reaches `day`. */
  streakBonuses?: { day: number; usdt: number }[];
  /** Site-wide announcement shown to everyone (empty = none). */
  announcement?: string;
}

export interface DB {
  version: 2;
  createdAt: number;
  clockOffsetMs: number;
  settings: Settings;
  tiers: Tier[];
  users: User[];
  campaigns: Campaign[];
  sessions: ViewSession[];
  rewards: Reward[];
  ledger: LedgerEntry[];
  deposits: Deposit[];
  withdrawals: Withdrawal[];
  kyc: KycSubmission[];
  fraud: FraudFlag[];
  notifications: Notification[];
  audit: AuditLog[];
  startLog: { userId: string; at: number }[];
}

export type Balances = Record<Bucket, Micro>;

export class PlatformError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlatformError";
  }
}
