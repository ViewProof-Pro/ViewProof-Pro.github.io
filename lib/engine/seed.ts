import type { DB, Settings, Tier } from "./types.ts";
import { toMicro } from "./util.ts";

export const DEFAULT_SETTINGS: Settings = {
  userRewardPercent: 50,
  level1Percent: 5,
  level2Percent: 2,
  reviewWindowHours: 48,
  minWithdrawalUsdt: 10,
  minCpvUsdt: 0.01,
  minDurationSeconds: 10,
  maxDurationSeconds: 120,
  campaignsRequireReview: true,
  solvencyBreaker: true,
  streakBonuses: [
    { day: 3, usdt: 0.05 },
    { day: 7, usdt: 0.15 },
    { day: 14, usdt: 0.35 },
    { day: 30, usdt: 1 },
  ],
  announcement: "",
  depositAddresses: {
    // Placeholders — replace with addresses you control before any real use.
    "TRC-20": "TDemoViewProofTreasuryAddr000000",
    "BEP-20": "0x000000000000000000000000000000000000dEaD",
    "ERC-20": "0x000000000000000000000000000000000000bEEF",
  },
};

export const DEFAULT_TIERS: Tier[] = [
  {
    id: "tier_free",
    name: "Free",
    priceMicro: 0,
    durationDays: 0,
    dailyAdLimit: 10,
    withdrawalFeePercent: 5,
    features: ["10 verified views per day", "50% of every CPV", "2-level referral share", "48h review window"],
    isDefault: true,
    active: true,
  },
  {
    id: "tier_bronze",
    name: "Bronze",
    priceMicro: toMicro(20),
    durationDays: 30,
    dailyAdLimit: 25,
    withdrawalFeePercent: 3.5,
    features: ["25 views per day", "3.5% withdrawal fee", "Priority support"],
    isDefault: false,
    active: true,
  },
  {
    id: "tier_silver",
    name: "Silver",
    priceMicro: toMicro(50),
    durationDays: 30,
    dailyAdLimit: 50,
    withdrawalFeePercent: 2,
    features: ["50 views per day", "2% withdrawal fee", "Priority support & view insights"],
    isDefault: false,
    active: true,
  },
];

export function emptyDB(now: number): DB {
  return {
    version: 2,
    createdAt: now,
    clockOffsetMs: 0,
    settings: structuredClone(DEFAULT_SETTINGS),
    tiers: structuredClone(DEFAULT_TIERS),
    users: [],
    campaigns: [],
    sessions: [],
    rewards: [],
    ledger: [],
    deposits: [],
    withdrawals: [],
    kyc: [],
    fraud: [],
    notifications: [],
    audit: [],
    startLog: [],
  };
}

export const DEMO_ACCOUNTS = [
  { role: "ADMIN", label: "Admin", email: "admin@viewproof.demo", password: "Admin#ViewProof1" },
  { role: "ADVERTISER", label: "Advertiser", email: "brand@viewproof.demo", password: "Brand#ViewProof1" },
  { role: "USER", label: "Viewer", email: "alice@viewproof.demo", password: "Viewer#ViewProof1" },
] as const;

export const DEMO_CAMPAIGNS = [
  {
    title: "Ceylon Tea Co. — Harvest Blend",
    headline: "High-grown. Hand-picked. Yours by Friday.",
    body: "Single-estate black tea from the hills of Nuwara Eliya, shipped fresh in compostable tins.",
    targetUrl: "https://example.com/ceylon-tea",
    brandColor: "#0f766e",
    durationSeconds: 15,
    cpv: 0.04,
    budget: 120,
  },
  {
    title: "Kandy Code Bootcamp",
    headline: "Ship your first web app in 12 weeks.",
    body: "Evening and weekend cohorts with mentors from Colombo's top product teams.",
    targetUrl: "https://example.com/bootcamp",
    brandColor: "#4f46e5",
    durationSeconds: 20,
    cpv: 0.06,
    budget: 150,
  },
  {
    title: "Lagoon Eco Lodge",
    headline: "Wake up to kingfishers, not alarms.",
    body: "Off-grid cabanas on the Negombo lagoon. Kayaks and breakfast included.",
    targetUrl: "https://example.com/eco-lodge",
    brandColor: "#c2410c",
    durationSeconds: 12,
    cpv: 0.03,
    budget: 90,
  },
];
