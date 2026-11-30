/**
 * ViewProof platform engine.
 *
 * A faithful port of the original Express/MongoDB service layer
 * (auth, tiers, campaigns, verified views, 2-level referrals, KYC,
 * withdrawals, deposits, fraud, solvency) that runs entirely in the
 * browser so the whole product can be hosted on GitHub Pages.
 *
 * Every balance change goes through a double-entry ledger whose entries are
 * SHA-256 hash-chained; `verifyLedger()` re-derives every balance and
 * re-checks every hash.
 */
import type {
  AuditLog, Balances, Bucket, Campaign, DB, Deposit, FraudFlag, KycSubmission, LedgerEntry,
  LedgerType, Micro, Network, Notification, Posting, Reward, Role, Settings, Tier, User,
  ViewSession, Withdrawal,
} from "./types.ts";
import { PlatformError } from "./types.ts";
import {
  DAY, HOUR, hashPassword, isValidAddress, isValidTxHash, passwordProblems, randomCode,
  randomDigits, randomHex, sha256, startOfDay, timingSafeEqual, toMicro, uid, youtubeIdFrom, fmt,
} from "./util.ts";
import { DEFAULT_SETTINGS, DEMO_ACCOUNTS, DEMO_CAMPAIGNS, emptyDB } from "./seed.ts";
import type { RemoteStore } from "./remote.ts";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const DB_KEY = "viewproof:db:v2";
/** Local copy of the shared database, kept separate from the browser-only workspace. */
const CLOUD_CACHE_KEY = "viewproof:cloud-cache:v2";
const SESSION_KEY = "viewproof:session";
const GENESIS = "0".repeat(64);
const SESSION_TTL = 7 * DAY;
const OTP_TTL = 10 * 60_000;
const DEPOSIT_TTL = 30 * 60_000;

const EMPTY_BAL = (): Balances => ({ available: 0, pending: 0, locked: 0, adBalance: 0 });

export type PublicUser = Omit<User, "passwordHash" | "passwordSalt" | "otp" | "reset">;

export interface DbStatus {
  /** "local": this browser only. "cloud": shared database. */
  mode: "local" | "cloud";
  host?: string;
  state: "connecting" | "ok" | "error";
  error?: string;
  rev: number;
  lastSyncAt?: number;
}

export class Platform {
  private db!: DB;
  private storage: StorageLike;
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private balanceCache: Map<string, Balances> | null = null;
  private remote?: RemoteStore;
  private seedOnInit: boolean;
  private rev = 0;
  private status: DbStatus;
  version = 0;
  ready: Promise<void>;

  constructor(storage: StorageLike, opts: { seed?: boolean; remote?: RemoteStore } = {}) {
    this.storage = storage;
    this.remote = opts.remote;
    this.seedOnInit = opts.seed ?? true;
    this.status = opts.remote
      ? { mode: "cloud", host: opts.remote.label, state: "connecting", rev: 0 }
      : { mode: "local", state: "ok", rev: 0 };
    this.ready = this.boot(this.seedOnInit);
  }

  // ───────────────────────── infrastructure ─────────────────────────

  private async boot(seed: boolean) {
    if (this.remote) return this.bootRemote(seed);
    const raw = this.storage.getItem(DB_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DB;
        if (parsed.version === 2) {
          this.db = parsed;
          await this.tickJobs();
          return;
        }
      } catch {
        /* fall through to fresh DB */
      }
    }
    this.db = emptyDB(Date.now());
    if (seed) await this.seedDemo();
    this.persist();
    await this.tickJobs();
  }

  // ───────────────────────── shared database ─────────────────────────

  private async bootRemote(seed: boolean) {
    try {
      await this.loadOrCreateRemote(seed);
    } catch (e) {
      this.markError(e);
      // Work from the last copy this browser saw; the next save will reconcile.
      const cached = this.readCloudCache();
      if (cached) {
        this.db = cached.data;
        this.rev = cached.rev;
      } else {
        this.db = emptyDB(Date.now());
        if (seed) await this.seedDemo();
        this.rev = 0;
      }
      this.balanceCache = null;
      this.bump();
    }
    await this.tickJobs();
  }

  /** Load the shared workspace, creating (and seeding) it on first use. */
  private async loadOrCreateRemote(seed: boolean) {
    const remote = this.remote!;
    const r = await remote.load();
    if (r && r.data && r.data.version === 2) {
      this.adopt(r.data, r.rev);
      this.markOk();
      return;
    }
    this.db = emptyDB(Date.now());
    if (seed) await this.seedDemo();
    const res = await remote.save(r?.rev ?? 0, this.db);
    if (res.ok) this.adopt(this.db, res.rev);
    else if (res.data) this.adopt(res.data, res.rev);
    this.markOk();
  }

  private readCloudCache(): { rev: number; data: DB } | null {
    try {
      const raw = this.storage.getItem(CLOUD_CACHE_KEY);
      if (!raw) return null;
      const c = JSON.parse(raw) as { rev: number; data: DB };
      return c?.data?.version === 2 ? c : null;
    } catch {
      return null;
    }
  }

  private writeCloudCache() {
    try {
      this.storage.setItem(CLOUD_CACHE_KEY, JSON.stringify({ rev: this.rev, data: this.db }));
    } catch {
      /* cache is best-effort (quota, private mode) */
    }
  }

  private adopt(data: DB, rev: number) {
    this.db = data;
    this.rev = rev;
    this.balanceCache = null;
    this.writeCloudCache();
    this.bump();
  }

  private markOk() {
    const changed = this.status.state !== "ok";
    this.status = { ...this.status, state: "ok", error: undefined, rev: this.rev, lastSyncAt: Date.now() };
    if (changed) this.bump();
  }

  private markError(e: unknown) {
    const error = e instanceof Error ? e.message : String(e);
    const changed = this.status.state !== "error" || this.status.error !== error;
    this.status = { ...this.status, state: "error", error, rev: this.rev };
    if (changed) this.bump();
  }

  /** Where the data lives and whether the last database round-trip worked. */
  dbStatus(): DbStatus {
    return { ...this.status, rev: this.rev };
  }

  get isShared(): boolean {
    return !!this.remote;
  }

  /** Pull changes other visitors made. Cheap when nothing changed (revision check only). */
  sync(): Promise<void> {
    if (!this.remote) return Promise.resolve();
    const remote = this.remote;
    return this.ready.then(() => this.queuedSync(remote));
  }

  private queuedSync(remote: RemoteStore): Promise<void> {
    const run = this.queue.then(async () => {
      try {
        const head = await remote.head();
        if (head === 0) {
          // Workspace was reset (or never created): start a fresh one.
          await this.loadOrCreateRemote(this.seedOnInit);
        } else if (head !== this.rev) {
          const r = await remote.load();
          if (r) this.adopt(r.data, r.rev);
        }
        this.markOk();
      } catch (e) {
        this.markError(e);
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Reload after another tab changed storage. */
  reloadFromStorage() {
    if (this.remote) {
      // Session changes are read live from storage; data comes from the database.
      this.bump();
      void this.sync();
      return;
    }
    const raw = this.storage.getItem(DB_KEY);
    if (!raw) return;
    try {
      this.db = JSON.parse(raw);
      this.balanceCache = null;
      this.bump();
    } catch {
      /* ignore */
    }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = () => this.version;

  private bump() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  private persist() {
    if (this.remote) this.writeCloudCache();
    else this.storage.setItem(DB_KEY, JSON.stringify(this.db));
    this.balanceCache = null;
    this.bump();
  }

  /**
   * Serialise every mutation so async hashing can't interleave.
   *
   * With a shared database the change is saved against the revision it was
   * based on. If another visitor saved first, the newer data is adopted and
   * the mutation re-runs on top of it, so rules (balances, limits) are always
   * checked against the latest state.
   */
  private tx<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(async () => {
      for (let attempt = 0; ; attempt++) {
        const snapshot = JSON.stringify(this.db);
        let out: T;
        try {
          out = await fn();
        } catch (e) {
          this.db = JSON.parse(snapshot);
          this.balanceCache = null;
          throw e;
        }
        if (!this.remote) {
          this.persist();
          return out;
        }
        if (JSON.stringify(this.db) === snapshot) {
          // Nothing to save (e.g. a no-op job tick).
          this.balanceCache = null;
          this.bump();
          return out;
        }
        let res;
        try {
          res = await this.remote.save(this.rev, this.db);
        } catch (e) {
          this.db = JSON.parse(snapshot);
          this.balanceCache = null;
          this.markError(e);
          throw new PlatformError(e instanceof Error ? e.message : "Couldn't save to the database");
        }
        if (res.ok) {
          this.rev = res.rev;
          this.markOk();
          this.persist();
          return out;
        }
        if (res.data) this.adopt(res.data, res.rev);
        else {
          this.db = JSON.parse(snapshot);
          this.balanceCache = null;
        }
        if (!res.data || attempt >= 4) {
          throw new PlatformError("Someone else changed the data at the same moment. Please try again.");
        }
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  now(): number {
    return Date.now() + (this.db?.clockOffsetMs ?? 0);
  }

  get settings(): Settings {
    return this.db.settings;
  }

  raw(): Readonly<DB> {
    return this.db;
  }

  // ───────────────────────── ledger ─────────────────────────

  private async post(type: LedgerType, postings: Posting[], description: string, ref?: string) {
    const clean = postings.filter((p) => p.delta !== 0);
    const sum = clean.reduce((s, p) => s + p.delta, 0);
    if (sum !== 0) throw new PlatformError(`Unbalanced ledger entry (${sum})`);
    for (const p of clean) {
      if (p.account.startsWith("external:") || p.account.startsWith("platform:")) continue;
      const bal = this.balance(p.account);
      if (bal[p.bucket] + p.delta < 0) {
        throw new PlatformError(`Insufficient ${p.bucket} balance`);
      }
    }
    const prev = this.db.ledger[this.db.ledger.length - 1];
    const body = {
      seq: (prev?.seq ?? 0) + 1,
      id: uid("le"),
      type,
      postings: clean,
      description,
      ref,
      createdAt: this.now(),
      prevHash: prev?.hash ?? GENESIS,
    };
    const hash = await sha256(JSON.stringify(body));
    const entry: LedgerEntry = { ...body, hash };
    this.db.ledger.push(entry);
    this.balanceCache = null;
    return entry;
  }

  private computeBalances(): Map<string, Balances> {
    const map = new Map<string, Balances>();
    for (const e of this.db.ledger) {
      for (const p of e.postings) {
        const b = map.get(p.account) ?? EMPTY_BAL();
        b[p.bucket] += p.delta;
        map.set(p.account, b);
      }
    }
    return map;
  }

  balance(account: string): Balances {
    if (!this.balanceCache) this.balanceCache = this.computeBalances();
    return { ...(this.balanceCache.get(account) ?? EMPTY_BAL()) };
  }

  userBalance(userId: string) {
    return this.balance(`user:${userId}`);
  }

  async verifyLedger() {
    let prevHash = GENESIS;
    const problems: string[] = [];
    let total = 0;
    for (const e of this.db.ledger) {
      const { hash, ...body } = e;
      if (e.prevHash !== prevHash) problems.push(`#${e.seq}: chain link broken`);
      const h = await sha256(JSON.stringify(body));
      if (h !== hash) problems.push(`#${e.seq}: hash mismatch (entry altered)`);
      const s = e.postings.reduce((a, p) => a + p.delta, 0);
      if (s !== 0) problems.push(`#${e.seq}: postings do not balance`);
      total += s;
      prevHash = hash;
    }
    // Reconcile reward records with pending balances.
    const pendingByUser = new Map<string, number>();
    for (const r of this.db.rewards) {
      if (r.status === "PENDING") pendingByUser.set(r.userId, (pendingByUser.get(r.userId) ?? 0) + r.amountMicro);
    }
    let walletsChecked = 0;
    for (const u of this.db.users) {
      walletsChecked++;
      const b = this.userBalance(u.id);
      const expected = pendingByUser.get(u.id) ?? 0;
      if (b.pending !== expected) problems.push(`${u.username}: pending ${fmt(b.pending)} ≠ rewards ${fmt(expected)}`);
      const locked = this.db.withdrawals
        .filter((w) => w.userId === u.id && w.status === "PENDING")
        .reduce((s, w) => s + w.amountMicro, 0);
      if (b.locked !== locked) problems.push(`${u.username}: locked ${fmt(b.locked)} ≠ open withdrawals ${fmt(locked)}`);
      for (const k of Object.keys(b) as Bucket[]) if (b[k] < 0) problems.push(`${u.username}: negative ${k}`);
    }
    return { ok: problems.length === 0, entries: this.db.ledger.length, walletsChecked, netSum: total, problems };
  }

  ledgerFor(userId: string): LedgerEntry[] {
    const acct = `user:${userId}`;
    return this.db.ledger.filter((e) => e.postings.some((p) => p.account === acct)).reverse();
  }

  // ───────────────────────── helpers ─────────────────────────

  private audit(actorId: string, action: string, target?: string, detail?: string) {
    const a: AuditLog = { id: uid("al"), actorId, action, target, detail, createdAt: this.now() };
    this.db.audit.unshift(a);
    if (this.db.audit.length > 500) this.db.audit.length = 500;
  }

  private notify(userId: string, kind: Notification["kind"], title: string, body: string) {
    this.db.notifications.unshift({ id: uid("nt"), userId, kind, title, body, read: false, createdAt: this.now() });
    if (this.db.notifications.length > 1000) this.db.notifications.length = 1000;
  }

  private notifyAdmins(title: string, body: string) {
    this.db.users.filter((u) => u.role === "ADMIN").forEach((a) => this.notify(a.id, "ALERT", title, body));
  }

  private user(id: string): User {
    const u = this.db.users.find((x) => x.id === id);
    if (!u) throw new PlatformError("User not found");
    return u;
  }

  private requireRole(id: string, ...roles: Role[]): User {
    const u = this.user(id);
    if (u.status !== "ACTIVE") throw new PlatformError("Account is not active");
    if (roles.length && !roles.includes(u.role)) throw new PlatformError("You do not have access to this action");
    return u;
  }

  publicUser(u: User): PublicUser {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, passwordSalt, otp, reset, ...rest } = u;
    return rest;
  }

  tierOf(u: User): Tier {
    const now = this.now();
    if (u.tierExpiresAt && u.tierExpiresAt < now) {
      return this.db.tiers.find((t) => t.isDefault)!;
    }
    return this.db.tiers.find((t) => t.id === u.tierId) ?? this.db.tiers.find((t) => t.isDefault)!;
  }

  /** Background jobs: release matured rewards, expire sessions & deposits, lapse tiers. */
  tickJobs(): Promise<number> {
    if (!this.db) return Promise.resolve(0);
    const now = this.now();
    const needs =
      this.db.sessions.some((s) => s.status === "STARTED" && s.expiresAt < now) ||
      this.db.deposits.some((d) => d.status === "AWAITING_TX" && d.expiresAt < now) ||
      this.db.users.some((u) => u.tierExpiresAt && u.tierExpiresAt < now) ||
      this.db.rewards.some((r) => r.status === "PENDING" && r.releaseAt <= now);
    if (!needs) return Promise.resolve(0);
    return this.tx(async () => {
      const t = this.now();
      let changed = 0;
      for (const s of this.db.sessions) {
        if (s.status === "STARTED" && s.expiresAt < t) { s.status = "EXPIRED"; changed++; }
      }
      for (const d of this.db.deposits) {
        if (d.status === "AWAITING_TX" && d.expiresAt < t) { d.status = "EXPIRED"; changed++; }
      }
      for (const u of this.db.users) {
        if (u.tierExpiresAt && u.tierExpiresAt < t) {
          const def = this.db.tiers.find((x) => x.isDefault)!;
          u.tierId = def.id;
          u.tierExpiresAt = undefined;
          this.notify(u.id, "INFO", "Tier ended", `Your tier expired. You are back on ${def.name}.`);
          changed++;
        }
      }
      const due = this.db.rewards.filter((r) => r.status === "PENDING" && r.releaseAt <= t);
      if (due.length) changed += await this.releaseRewards(due.map((r) => r.id));
      return changed;
    });
  }

  private async releaseRewards(ids: string[]) {
    const flaggedUsers = new Set(this.db.fraud.filter((f) => f.status === "OPEN" && f.riskScore >= 80).map((f) => f.userId));
    const byUser = new Map<string, Reward[]>();
    for (const id of ids) {
      const r = this.db.rewards.find((x) => x.id === id);
      if (!r || r.status !== "PENDING") continue;
      if (flaggedUsers.has(r.userId)) continue; // held while a high-risk flag is open
      byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
    }
    for (const [userId, rs] of byUser) {
      const total = rs.reduce((s, r) => s + r.amountMicro, 0);
      await this.post(
        "REWARD_RELEASED",
        [
          { account: `user:${userId}`, bucket: "pending", delta: -total },
          { account: `user:${userId}`, bucket: "available", delta: total },
        ],
        `${rs.length} reward${rs.length > 1 ? "s" : ""} cleared the review window`,
      );
      rs.forEach((r) => (r.status = "RELEASED"));
      this.notify(userId, "TRANSACTION", "Rewards released", `${fmt(total)} USDT is now withdrawable.`);
    }
    return byUser.size;
  }

  // ───────────────────────── seed ─────────────────────────

  private async seedDemo() {
    const now = this.now();
    const mk = async (
      name: string, email: string, username: string, password: string, role: Role, referredBy?: string,
    ) => {
      const { hash, salt } = await hashPassword(password);
      const u: User = {
        id: uid("usr"), name, email, phone: "+94770000000", username, role, status: "ACTIVE",
        passwordHash: hash, passwordSalt: salt, emailVerified: true, failedLogins: 0,
        referralCode: `VP${randomCode(6)}`, referredBy, tierId: "tier_free",
        kycStatus: role === "USER" ? "NONE" : "APPROVED",
        deviceFingerprint: `seed-${username}`, createdAt: now - 20 * DAY,
      };
      this.db.users.push(u);
      return u;
    };
    const [adminA, brandA, aliceA] = DEMO_ACCOUNTS;
    const admin = await mk("Platform Admin", adminA.email, "admin", adminA.password, "ADMIN");
    const brand = await mk("Lanka Brands Ltd", brandA.email, "lankabrands", brandA.password, "ADVERTISER");
    const alice = await mk("Alice Perera", aliceA.email, "alice", aliceA.password, "USER");
    const bob = await mk("Bob Fernando", "bob@viewproof.demo", "bob", "Viewer#ViewProof1", "USER", alice.id);
    await mk("Carol Silva", "carol@viewproof.demo", "carol", "Viewer#ViewProof1", "USER", bob.id);
    alice.kycStatus = "APPROVED";
    this.db.kyc.push({
      id: uid("kyc"), userId: alice.id, legalName: alice.name, country: "Sri Lanka", documentType: "NATIONAL_ID",
      documentLast4: "421V", documentHash: await sha256("seed"), status: "APPROVED", createdAt: now - 10 * DAY, reviewedAt: now - 9 * DAY,
    });

    // Advertiser deposit (approved) → escrow three campaigns.
    const dep: Deposit = {
      id: uid("dep"), advertiserId: brand.id, network: "TRC-20", amountMicro: toMicro(500),
      platformAddress: this.db.settings.depositAddresses["TRC-20"], txHash: randomHex(32), status: "APPROVED",
      expiresAt: now, adminNote: "Seed deposit", createdAt: now - 15 * DAY,
    };
    this.db.deposits.push(dep);
    await this.post("ADVERTISER_DEPOSIT", [
      { account: "external:chain", bucket: "available", delta: -dep.amountMicro },
      { account: `user:${brand.id}`, bucket: "adBalance", delta: dep.amountMicro },
    ], "500 USDT TRC-20 deposit verified on-chain", dep.id);

    for (const c of DEMO_CAMPAIGNS) {
      const camp: Campaign = {
        id: uid("cmp"), advertiserId: brand.id, title: c.title, headline: c.headline, body: c.body,
        targetUrl: c.targetUrl, brandColor: c.brandColor, durationSeconds: c.durationSeconds,
        cpvMicro: toMicro(c.cpv), budgetMicro: toMicro(c.budget), spentMicro: 0, validViews: 0,
        invalidViews: 0, status: "ACTIVE", createdAt: now - 14 * DAY,
      };
      this.db.campaigns.push(camp);
      await this.post("CAMPAIGN_FUNDED", [
        { account: `user:${brand.id}`, bucket: "adBalance", delta: -camp.budgetMicro },
        { account: `campaign:${camp.id}`, bucket: "available", delta: camp.budgetMicro },
      ], `Escrowed budget for "${camp.title}"`, camp.id);
    }

    // A little history so dashboards aren't empty: bob views → alice earns L1.
    const first = this.db.campaigns[0];
    for (const [viewer, daysAgo] of [[bob, 3], [alice, 3], [bob, 1], [alice, 0]] as const) {
      await this.settleView(viewer, first, now - daysAgo * DAY - HOUR, uid("vs"));
    }
    alice.streak = { days: 2, lastDay: startOfDay(now), best: 4 };
    bob.streak = { days: 1, lastDay: startOfDay(now - DAY), best: 2 };
    this.notify(alice.id, "INFO", "Welcome to ViewProof", "This is a demo workspace. No real USDT moves.");
    this.audit(admin.id, "SEED", undefined, "Demo workspace created");
  }

  // ───────────────────────── auth ─────────────────────────

  currentUserId(): string | null {
    const raw = this.storage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as { userId: string; expiresAt: number; epoch?: number };
      if (s.expiresAt < Date.now()) return null;
      const u = this.db.users.find((x) => x.id === s.userId);
      if (!u || u.status === "BANNED" || u.status === "SUSPENDED") return null;
      if ((s.epoch ?? 0) !== (u.sessionEpoch ?? 0)) return null; // signed out everywhere
      return s.userId;
    } catch {
      return null;
    }
  }

  currentUser(): PublicUser | null {
    const id = this.currentUserId();
    if (!id) return null;
    const u = this.db.users.find((x) => x.id === id);
    return u ? this.publicUser(u) : null;
  }

  register(input: {
    name: string; email: string; phone: string; username: string; password: string;
    referralCode?: string; role: "USER" | "ADVERTISER"; deviceFingerprint?: string;
  }) {
    return this.tx(async () => {
      const email = input.email.trim().toLowerCase();
      const username = input.username.trim().toLowerCase();
      if (!input.name.trim()) throw new PlatformError("Name is required");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PlatformError("Enter a valid email");
      if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new PlatformError("Username: 3–20 letters, numbers or _");
      if (!/^\+?[0-9 ()-]{7,20}$/.test(input.phone.trim())) throw new PlatformError("Enter a valid phone number");
      const pw = passwordProblems(input.password);
      if (pw.length) throw new PlatformError(`Password needs ${pw.join(", ")}`);
      if (this.db.users.some((u) => u.email === email)) throw new PlatformError("Email already registered");
      if (this.db.users.some((u) => u.username === username)) throw new PlatformError("Username taken");

      let referredBy: string | undefined;
      const code = input.referralCode?.trim().toUpperCase();
      if (code) {
        const ref = this.db.users.find((u) => u.referralCode === code && u.role === "USER");
        if (!ref) throw new PlatformError("Referral code not found");
        if (input.role !== "USER") throw new PlatformError("Referral codes apply to viewer accounts only");
        referredBy = ref.id;
      }
      const { hash, salt } = await hashPassword(input.password);
      const otp = randomDigits(6);
      const u: User = {
        id: uid("usr"), name: input.name.trim(), email, phone: input.phone.trim(), username,
        role: input.role, status: "PENDING_VERIFICATION", passwordHash: hash, passwordSalt: salt,
        emailVerified: false, otp: { code: otp, expiresAt: this.now() + OTP_TTL, attempts: 0 }, failedLogins: 0,
        referralCode: `VP${randomCode(6)}`, referredBy, tierId: "tier_free", kycStatus: "NONE",
        deviceFingerprint: input.deviceFingerprint, createdAt: this.now(),
      };
      this.db.users.push(u);
      this.notify(u.id, "INBOX", "Your ViewProof verification code", `Your code is ${otp}. It expires in 10 minutes.`);
      this.flagSharedDevice(u);
      return { userId: u.id, email, demoOtp: otp };
    });
  }

  resendOtp(email: string) {
    return this.tx(() => {
      const u = this.db.users.find((x) => x.email === email.trim().toLowerCase());
      if (!u || u.emailVerified) throw new PlatformError("Nothing to verify for this email");
      const otp = randomDigits(6);
      u.otp = { code: otp, expiresAt: this.now() + OTP_TTL, attempts: 0 };
      this.notify(u.id, "INBOX", "Your ViewProof verification code", `Your code is ${otp}. It expires in 10 minutes.`);
      return { demoOtp: otp };
    });
  }

  verifyOtp(email: string, code: string) {
    return this.tx(() => {
      const u = this.db.users.find((x) => x.email === email.trim().toLowerCase());
      if (!u || !u.otp) throw new PlatformError("No pending verification");
      if (u.otp.expiresAt < this.now()) throw new PlatformError("Code expired — request a new one");
      if (u.otp.attempts >= 5) throw new PlatformError("Too many attempts — request a new code");
      if (!timingSafeEqual(u.otp.code, code.trim())) {
        u.otp.attempts++;
        return "Incorrect code"; // committed (attempt counter), then thrown by caller
      }
      u.otp = undefined;
      u.emailVerified = true;
      u.status = "ACTIVE";
      this.notify(u.id, "SUCCESS", "Email verified", "Your account is active. Welcome aboard!");
      return null;
    }).then((err) => {
      if (err) throw new PlatformError(err);
      return true;
    });
  }

  login(identifier: string, password: string) {
    return this.tx(async () => {
      const id = identifier.trim().toLowerCase();
      const u = this.db.users.find((x) => x.email === id || x.username === id);
      const generic = "Invalid email/username or password";
      if (!u) {
        await hashPassword(password); // equalise timing
        throw new PlatformError(generic);
      }
      const now = this.now();
      if (u.lockedUntil && u.lockedUntil > now) {
        throw new PlatformError(`Too many failed attempts. Try again in ${Math.ceil((u.lockedUntil - now) / 60000)} min.`);
      }
      const { hash } = await hashPassword(password, u.passwordSalt);
      if (!timingSafeEqual(hash, u.passwordHash)) {
        u.failedLogins++;
        if (u.failedLogins >= 5) {
          u.lockedUntil = now + 15 * 60_000;
          u.failedLogins = 0;
        }
        return { error: generic }; // commit the counter, caller throws
      }
      if (u.status === "PENDING_VERIFICATION") throw new PlatformError("VERIFY_EMAIL");
      if (u.status === "SUSPENDED" || u.status === "BANNED") throw new PlatformError(`Account ${u.status.toLowerCase()}`);
      u.failedLogins = 0;
      u.lockedUntil = undefined;
      u.lastLoginAt = now;
      this.startSession(u);
      return { user: this.publicUser(u) };
    }).then((r) => {
      if ("error" in r && r.error) throw new PlatformError(r.error);
      return (r as { user: PublicUser }).user;
    });
  }

  logout() {
    this.storage.removeItem(SESSION_KEY);
    this.bump();
  }

  private startSession(u: User) {
    this.storage.setItem(SESSION_KEY, JSON.stringify({ userId: u.id, expiresAt: Date.now() + SESSION_TTL, epoch: u.sessionEpoch ?? 0 }));
  }

  /** Sign this account out on every device and browser, keeping this one signed in if `keepThis`. */
  logoutEverywhere(userId: string, keepThis = true) {
    return this.tx(() => {
      const u = this.user(userId);
      u.sessionEpoch = (u.sessionEpoch ?? 0) + 1;
      if (keepThis) this.startSession(u);
      else this.storage.removeItem(SESSION_KEY);
      this.audit(userId, "SESSIONS_REVOKED");
      this.notify(userId, "INFO", "Signed out on other devices", "Every other session for your account has ended.");
    });
  }

  /**
   * Start a password reset. Always succeeds (so it doesn't reveal which emails
   * exist); `demoCode` is only returned because this demo can't send email.
   */
  requestPasswordReset(email: string) {
    return this.tx(() => {
      const u = this.db.users.find((x) => x.email === email.trim().toLowerCase());
      if (!u || u.status === "BANNED") return { demoCode: null as string | null };
      const code = randomDigits(6);
      u.reset = { code, expiresAt: this.now() + OTP_TTL, attempts: 0 };
      this.notify(u.id, "INBOX", "Password reset code", `Your reset code is ${code}. It expires in 10 minutes. Ignore this if you didn't ask.`);
      return { demoCode: code as string | null };
    });
  }

  resetPassword(email: string, code: string, next: string) {
    return this.tx(async () => {
      const u = this.db.users.find((x) => x.email === email.trim().toLowerCase());
      if (!u || !u.reset) throw new PlatformError("No reset in progress. Request a new code.");
      if (u.reset.expiresAt < this.now()) throw new PlatformError("Code expired — request a new one");
      if (u.reset.attempts >= 5) throw new PlatformError("Too many attempts — request a new code");
      if (!timingSafeEqual(u.reset.code, code.trim())) {
        u.reset.attempts++;
        return "Incorrect code";
      }
      const pw = passwordProblems(next);
      if (pw.length) throw new PlatformError(`Password needs ${pw.join(", ")}`);
      const h = await hashPassword(next);
      u.passwordHash = h.hash;
      u.passwordSalt = h.salt;
      u.reset = undefined;
      u.failedLogins = 0;
      u.lockedUntil = undefined;
      u.sessionEpoch = (u.sessionEpoch ?? 0) + 1;
      if (u.status === "PENDING_VERIFICATION") { u.status = "ACTIVE"; u.emailVerified = true; u.otp = undefined; }
      this.audit(u.id, "PASSWORD_RESET");
      this.notify(u.id, "ALERT", "Password reset", "Your password was reset and all devices were signed out.");
      return null;
    }).then((err) => {
      if (err) throw new PlatformError(err);
      return true;
    });
  }

  /** Set or clear the profile picture (a small data: URL made in the browser). */
  setAvatar(userId: string, dataUrl: string | null) {
    return this.tx(() => {
      const u = this.user(userId);
      if (dataUrl === null) { u.avatar = undefined; return; }
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) throw new PlatformError("Unsupported image");
      if (dataUrl.length > 40_000) throw new PlatformError("Image is too large");
      u.avatar = dataUrl;
    });
  }

  changePassword(userId: string, current: string, next: string) {
    return this.tx(async () => {
      const u = this.user(userId);
      const { hash } = await hashPassword(current, u.passwordSalt);
      if (!timingSafeEqual(hash, u.passwordHash)) throw new PlatformError("Current password is incorrect");
      const pw = passwordProblems(next);
      if (pw.length) throw new PlatformError(`Password needs ${pw.join(", ")}`);
      const h = await hashPassword(next);
      u.passwordHash = h.hash;
      u.passwordSalt = h.salt;
      u.sessionEpoch = (u.sessionEpoch ?? 0) + 1;
      this.startSession(u);
      this.audit(userId, "PASSWORD_CHANGED");
      this.notify(userId, "INFO", "Password changed", "If this wasn't you, contact support immediately.");
    });
  }

  updateProfile(userId: string, patch: { name?: string; phone?: string }) {
    return this.tx(() => {
      const u = this.user(userId);
      if (patch.name !== undefined) {
        if (!patch.name.trim()) throw new PlatformError("Name is required");
        u.name = patch.name.trim();
      }
      if (patch.phone !== undefined) {
        if (!/^\+?[0-9 ()-]{7,20}$/.test(patch.phone.trim())) throw new PlatformError("Enter a valid phone number");
        u.phone = patch.phone.trim();
      }
    });
  }

  // ───────────────────────── fraud ─────────────────────────

  private addFlag(userId: string, kind: FraudFlag["kind"], riskScore: number, detail: string) {
    const exists = this.db.fraud.find((f) => f.userId === userId && f.kind === kind && f.status === "OPEN");
    if (exists) {
      exists.riskScore = Math.max(exists.riskScore, riskScore);
      exists.detail = detail;
      return;
    }
    this.db.fraud.unshift({ id: uid("fr"), userId, kind, riskScore, detail, status: "OPEN", createdAt: this.now() });
    this.notifyAdmins("New fraud flag", `${kind} on ${this.user(userId).username}: ${detail}`);
  }

  private flagSharedDevice(u: User) {
    if (!u.deviceFingerprint) return;
    const others = this.db.users.filter((x) => x.id !== u.id && x.deviceFingerprint === u.deviceFingerprint);
    if (others.length) {
      this.addFlag(u.id, "SHARED_DEVICE", 60 + Math.min(30, others.length * 10),
        `Device also used by ${others.map((o) => o.username).join(", ")}`);
    }
  }

  // ───────────────────────── tiers ─────────────────────────

  tiers(): Tier[] {
    return this.db.tiers.filter((t) => t.active);
  }

  purchaseTier(userId: string, tierId: string) {
    return this.tx(async () => {
      const u = this.requireRole(userId, "USER");
      const t = this.db.tiers.find((x) => x.id === tierId && x.active);
      if (!t) throw new PlatformError("Tier not available");
      if (t.isDefault) throw new PlatformError("You are already on the free tier by default");
      const bal = this.userBalance(u.id);
      if (bal.available < t.priceMicro) {
        throw new PlatformError(`Needs ${fmt(t.priceMicro)} USDT available — you have ${fmt(bal.available)}`);
      }
      await this.post("TIER_PURCHASE", [
        { account: `user:${u.id}`, bucket: "available", delta: -t.priceMicro },
        { account: "platform:revenue", bucket: "available", delta: t.priceMicro },
      ], `${t.name} tier · ${t.durationDays} days`, t.id);
      const base = u.tierId === t.id && u.tierExpiresAt && u.tierExpiresAt > this.now() ? u.tierExpiresAt : this.now();
      u.tierId = t.id;
      u.tierExpiresAt = t.durationDays ? base + t.durationDays * DAY : undefined;
      this.notify(u.id, "SUCCESS", `${t.name} tier active`, `${t.dailyAdLimit} daily views until ${new Date(u.tierExpiresAt ?? 0).toLocaleDateString()}.`);
    });
  }

  // ───────────────────────── ads / views ─────────────────────────

  private viewsToday(userId: string) {
    const sod = startOfDay(this.now());
    return this.db.sessions.filter((s) => s.userId === userId && s.status === "COMPLETED" && (s.completedAt ?? 0) >= sod).length;
  }

  private userShare(c: Campaign) {
    return Math.floor((c.cpvMicro * this.db.settings.userRewardPercent) / 100);
  }

  feed(userId: string) {
    const u = this.user(userId);
    const tier = this.tierOf(u);
    const viewsToday = this.viewsToday(userId);
    const sod = startOfDay(this.now());
    const seenToday = new Set(
      this.db.sessions.filter((s) => s.userId === userId && s.status === "COMPLETED" && (s.completedAt ?? 0) >= sod).map((s) => s.campaignId),
    );
    const ads = this.db.campaigns
      .filter((c) => c.status === "ACTIVE" && c.budgetMicro - c.spentMicro >= c.cpvMicro)
      .sort((a, b) => b.cpvMicro - a.cpvMicro)
      .map((c) => ({
        id: c.id, title: c.title, headline: c.headline, brandColor: c.brandColor,
        durationSeconds: c.durationSeconds, rewardMicro: this.userShare(c), watchedToday: seenToday.has(c.id),
      }));
    const active = this.db.sessions.find((s) => s.userId === userId && s.status === "STARTED" && s.expiresAt > this.now());
    return {
      tier, dailyCap: tier.dailyAdLimit, viewsToday, remaining: Math.max(0, tier.dailyAdLimit - viewsToday),
      ads, activeSessionToken: active?.token,
    };
  }

  campaign(id: string) {
    return this.db.campaigns.find((c) => c.id === id);
  }

  startView(userId: string, campaignId: string) {
    return this.tx(() => {
      const u = this.requireRole(userId, "USER");
      const now = this.now();
      // Expire any stale session first.
      this.db.sessions.forEach((s) => { if (s.status === "STARTED" && s.expiresAt < now) s.status = "EXPIRED"; });
      const active = this.db.sessions.find((s) => s.userId === u.id && s.status === "STARTED");
      if (active) {
        if (active.campaignId === campaignId) return active; // resume
        throw new PlatformError("Finish or abandon your current ad first.");
      }
      const tier = this.tierOf(u);
      if (this.viewsToday(u.id) >= tier.dailyAdLimit) {
        throw new PlatformError(`Daily limit reached (${tier.dailyAdLimit}). Come back tomorrow.`);
      }
      const c = this.db.campaigns.find((x) => x.id === campaignId);
      if (!c || c.status !== "ACTIVE" || c.budgetMicro - c.spentMicro < c.cpvMicro) {
        throw new PlatformError("This campaign is paused or out of budget.");
      }
      // Velocity check: >6 starts in 2 minutes.
      this.db.startLog = this.db.startLog.filter((l) => l.at > now - 10 * 60_000);
      this.db.startLog.push({ userId: u.id, at: now });
      const recent = this.db.startLog.filter((l) => l.userId === u.id && l.at > now - 2 * 60_000).length;
      if (recent > 6) this.addFlag(u.id, "VELOCITY", 70, `${recent} view starts within 2 minutes`);

      const s: ViewSession = {
        id: uid("vs"), token: randomHex(16), userId: u.id, campaignId: c.id, durationSeconds: c.durationSeconds,
        rewardMicro: this.userShare(c), status: "STARTED", startedAt: now, expiresAt: now + (c.durationSeconds + 120) * 1000,
      };
      this.db.sessions.unshift(s);
      if (this.db.sessions.length > 5000) this.db.sessions.length = 5000;
      return s;
    });
  }

  abandonView(userId: string, token: string) {
    return this.tx(() => {
      const s = this.db.sessions.find((x) => x.token === token && x.userId === userId);
      if (s && s.status === "STARTED") {
        s.status = "EXPIRED";
        s.invalidReasons = ["Abandoned by viewer"];
      }
    });
  }

  completeView(userId: string, token: string, report: { visibleSeconds: number; hiddenSeconds: number }) {
    return this.tx(async () => {
      const u = this.requireRole(userId, "USER");
      const s = this.db.sessions.find((x) => x.token === token && x.userId === u.id);
      if (!s) throw new PlatformError("View session not found");
      if (s.status !== "STARTED") throw new PlatformError(`Session already ${s.status.toLowerCase()}`);
      const now = this.now();
      const wall = Math.floor((now - s.startedAt) / 1000);
      const visible = Math.min(Math.max(0, report.visibleSeconds), wall);
      const need = Math.ceil(s.durationSeconds * 0.75);
      const reasons: string[] = [];
      if (now > s.expiresAt) reasons.push("Session expired before completion.");
      if (wall < need) reasons.push(`Only ${wall}s elapsed; ${need}s required.`);
      if (visible < need) reasons.push(`Ad was visible for ${visible}s; ${need}s required.`);
      if (report.hiddenSeconds > s.durationSeconds * 0.25) reasons.push("Tab was hidden for more than 25% of the ad.");

      const c = this.db.campaigns.find((x) => x.id === s.campaignId)!;
      s.visibleSeconds = visible;
      s.hiddenSeconds = report.hiddenSeconds;
      if (reasons.length) {
        s.status = "INVALID";
        s.invalidReasons = reasons;
        c.invalidViews++;
        const recentInvalid = this.db.sessions.filter((x) => x.userId === u.id && x.status === "INVALID" && x.startedAt > now - DAY).length;
        if (recentInvalid >= 5) this.addFlag(u.id, "INVALID_VIEW_STREAK", 80, `${recentInvalid} invalid views in 24h`);
        // Persist the INVALID marker, then report the failure.
        return { ok: false as const, reasons };
      }
      if (c.budgetMicro - c.spentMicro < c.cpvMicro) {
        s.status = "INVALID";
        s.invalidReasons = ["Campaign budget ran out during the view."];
        return { ok: false as const, reasons: s.invalidReasons };
      }
      const reward = await this.settleView(u, c, now, s.id);
      s.status = "COMPLETED";
      s.completedAt = now;
      const bonus = await this.advanceStreak(u, now, s.id);
      return { ok: true as const, rewardMicro: reward.amountMicro, releaseAt: reward.releaseAt, streakDays: u.streak?.days ?? 1, bonusMicro: bonus };
    });
  }

  /** Split one CPV across viewer, two upline levels and the platform. */
  private async settleView(viewer: User, c: Campaign, at: number, sessionId: string) {
    const st = this.db.settings;
    const releaseAt = at + st.reviewWindowHours * HOUR;
    const userAmt = this.userShare(c);
    const postings: Posting[] = [
      { account: `campaign:${c.id}`, bucket: "available", delta: -c.cpvMicro },
      { account: `user:${viewer.id}`, bucket: "pending", delta: userAmt },
    ];
    const mkReward = (userId: string, kind: Reward["kind"], amountMicro: number): Reward => ({
      id: uid("rw"), userId, kind, amountMicro, sessionId, campaignId: c.id, sourceUserId: viewer.id,
      releaseAt, status: "PENDING", createdAt: at,
    });
    const rewards: Reward[] = [mkReward(viewer.id, "VIEW", userAmt)];
    let distributed = userAmt;
    const l1 = viewer.referredBy ? this.db.users.find((x) => x.id === viewer.referredBy) : undefined;
    const l2 = l1?.referredBy ? this.db.users.find((x) => x.id === l1.referredBy) : undefined;
    for (const [ref, pct, kind] of [[l1, st.level1Percent, "REFERRAL_L1"], [l2, st.level2Percent, "REFERRAL_L2"]] as const) {
      if (!ref || ref.status !== "ACTIVE") continue;
      const amt = Math.floor((c.cpvMicro * pct) / 100);
      if (amt <= 0) continue;
      postings.push({ account: `user:${ref.id}`, bucket: "pending", delta: amt });
      rewards.push(mkReward(ref.id, kind, amt));
      distributed += amt;
    }
    postings.push({ account: "platform:revenue", bucket: "available", delta: c.cpvMicro - distributed });
    await this.post("AD_VIEW_REWARD", postings, `Verified view · "${c.title}"`, sessionId);
    this.db.rewards.push(...rewards);
    c.spentMicro += c.cpvMicro;
    c.validViews++;
    if (c.budgetMicro - c.spentMicro < c.cpvMicro) {
      c.status = "COMPLETED";
      await this.refundCampaignRemainder(c, "Campaign finished — unused budget returned");
      this.notify(c.advertiserId, "INFO", "Campaign completed", `"${c.title}" delivered ${c.validViews} verified views.`);
    }
    return rewards[0];
  }

  private async refundCampaignRemainder(c: Campaign, description: string) {
    const left = this.balance(`campaign:${c.id}`).available;
    if (left > 0) {
      await this.post("CAMPAIGN_REFUND", [
        { account: `campaign:${c.id}`, bucket: "available", delta: -left },
        { account: `user:${c.advertiserId}`, bucket: "adBalance", delta: left },
      ], description, c.id);
    }
  }

  // ───────────────────────── streaks & leaderboard ─────────────────────────

  private streakBonuses() {
    return this.db.settings.streakBonuses ?? DEFAULT_SETTINGS.streakBonuses ?? [];
  }

  /** Count consecutive viewing days; pay a milestone bonus out of platform revenue. */
  private async advanceStreak(u: User, at: number, sessionId: string): Promise<Micro> {
    const today = startOfDay(at);
    const st = u.streak ?? { days: 0, lastDay: 0, best: 0 };
    if (st.lastDay === today) return 0;
    const gap = Math.round((today - st.lastDay) / DAY);
    st.days = gap === 1 ? st.days + 1 : 1;
    st.lastDay = today;
    st.best = Math.max(st.best, st.days);
    u.streak = st;
    const m = this.streakBonuses().find((b) => b.day === st.days);
    if (!m || !(m.usdt > 0)) return 0;
    const amt = toMicro(m.usdt);
    const revenue = this.balance("platform:revenue").available;
    if (revenue < amt) return 0; // bonuses only come out of revenue the platform has actually earned
    await this.post("STREAK_BONUS", [
      { account: "platform:revenue", bucket: "available", delta: -amt },
      { account: `user:${u.id}`, bucket: "pending", delta: amt },
    ], `${st.days}-day streak bonus for @${u.username}`, sessionId);
    this.db.rewards.push({
      id: uid("rw"), userId: u.id, kind: "STREAK_BONUS", amountMicro: amt, sessionId, campaignId: "",
      sourceUserId: u.id, releaseAt: at + this.db.settings.reviewWindowHours * HOUR, status: "PENDING", createdAt: at,
    });
    this.notify(u.id, "SUCCESS", `${st.days}-day streak!`, `${fmt(amt)} USDT bonus added to pending.`);
    return amt;
  }

  /** Current streak (0 if a day was missed), best ever and the next milestone. */
  streakFor(userId: string) {
    const u = this.user(userId);
    const today = startOfDay(this.now());
    const st = u.streak;
    const gap = st ? Math.round((today - st.lastDay) / DAY) : Infinity;
    const days = st && gap <= 1 ? st.days : 0;
    const next = this.streakBonuses().filter((b) => b.day > days).sort((a, b) => a.day - b.day)[0];
    return { days, best: st?.best ?? 0, todayDone: gap === 0, next: next ? { day: next.day, micro: toMicro(next.usdt) } : null, milestones: this.streakBonuses() };
  }

  /** Top viewers by verified views over the last `days` days. Names are partly masked. */
  leaderboard(days = 7, me?: string) {
    const since = this.now() - days * DAY;
    const counts = new Map<string, { views: number; earned: number }>();
    for (const r of this.db.rewards) {
      if (r.kind !== "VIEW" || r.status === "CANCELLED" || r.createdAt < since) continue;
      const c = counts.get(r.userId) ?? { views: 0, earned: 0 };
      c.views++;
      c.earned += r.amountMicro;
      counts.set(r.userId, c);
    }
    const rows = [...counts.entries()]
      .map(([userId, c]) => {
        const u = this.db.users.find((x) => x.id === userId);
        return u && u.role === "USER" && u.status === "ACTIVE"
          ? { userId, name: userId === me ? `@${u.username}` : `@${u.username.slice(0, 2)}${"•".repeat(Math.max(2, u.username.length - 3))}${u.username.slice(-1)}`, avatar: u.avatar, ...c, streak: this.streakFor(userId).days, isMe: userId === me }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((a, b) => b.views - a.views || b.earned - a.earned)
      .map((r, i) => ({ ...r, rank: i + 1 }));
    return { top: rows.slice(0, 20), me: rows.find((r) => r.isMe) ?? null, total: rows.length };
  }

  // ───────────────────────── analytics series ─────────────────────────

  private days(n: number) {
    const today = startOfDay(this.now());
    return Array.from({ length: n }, (_, i) => today - (n - 1 - i) * DAY);
  }

  /** Daily rewards earned (any status but cancelled) for the last `n` days. */
  earningsSeries(userId: string, n = 14) {
    const days = this.days(n);
    const out = days.map((day) => ({ day, micro: 0 }));
    for (const r of this.db.rewards) {
      if (r.userId !== userId || r.status === "CANCELLED") continue;
      const i = days.findIndex((d) => r.createdAt >= d && r.createdAt < d + DAY);
      if (i >= 0) out[i].micro += r.amountMicro;
    }
    return out;
  }

  /** Verified and rejected views per day for one campaign. */
  campaignSeries(campaignId: string, n = 14) {
    const days = this.days(n);
    const out = days.map((day) => ({ day, valid: 0, invalid: 0, spend: 0 }));
    const c = this.db.campaigns.find((x) => x.id === campaignId);
    const at = (t: number) => days.findIndex((d) => t >= d && t < d + DAY);
    for (const r of this.db.rewards) {
      if (r.campaignId !== campaignId || r.kind !== "VIEW") continue;
      const i = at(r.createdAt);
      if (i >= 0) { out[i].valid++; out[i].spend += c?.cpvMicro ?? 0; }
    }
    for (const s of this.db.sessions) {
      if (s.campaignId !== campaignId || s.status !== "INVALID") continue;
      const i = at(s.startedAt);
      if (i >= 0) out[i].invalid++;
    }
    return out;
  }

  /** Platform-wide daily views, sign-ups and revenue. */
  platformSeries(n = 14) {
    const days = this.days(n);
    const idx = (t: number) => days.findIndex((d) => t >= d && t < d + DAY);
    const out = days.map((day) => ({ day, views: 0, signups: 0, revenue: 0 }));
    for (const r of this.db.rewards) if (r.kind === "VIEW") { const i = idx(r.createdAt); if (i >= 0) out[i].views++; }
    for (const u of this.db.users) { const i = idx(u.createdAt); if (i >= 0) out[i].signups++; }
    for (const e of this.db.ledger) {
      const i = idx(e.createdAt);
      if (i < 0) continue;
      for (const p of e.postings) if (p.account === "platform:revenue" || p.account === "platform:fees") out[i].revenue += p.delta;
    }
    return out;
  }

  adminKpis() {
    const now = this.now();
    const sod = startOfDay(now);
    const done = this.db.rewards.filter((r) => r.kind === "VIEW" && r.status !== "CANCELLED");
    const viewersToday = new Set(done.filter((r) => r.createdAt >= sod).map((r) => r.userId));
    const viewers7 = new Set(done.filter((r) => r.createdAt >= now - 7 * DAY).map((r) => r.userId));
    const by = (r: Role) => this.db.users.filter((u) => u.role === r).length;
    const invalid = this.db.sessions.filter((s) => s.status === "INVALID").length;
    return {
      users: by("USER"), advertisers: by("ADVERTISER"), admins: by("ADMIN"),
      viewsToday: done.filter((r) => r.createdAt >= sod).length,
      activeToday: viewersToday.size, active7d: viewers7.size,
      signups7d: this.db.users.filter((u) => u.createdAt >= now - 7 * DAY).length,
      activeCampaigns: this.db.campaigns.filter((c) => c.status === "ACTIVE").length,
      validRate: done.length + invalid ? done.length / (done.length + invalid) : 1,
    };
  }

  // ───────────────────────── notifications ─────────────────────────

  deleteNotification(userId: string, id: string) {
    return this.tx(() => {
      this.db.notifications = this.db.notifications.filter((n) => !(n.userId === userId && n.id === id));
    });
  }

  clearNotifications(userId: string) {
    return this.tx(() => {
      this.db.notifications = this.db.notifications.filter((n) => n.userId !== userId);
    });
  }

  /** Admin message to everyone (or one role), delivered as a notification. */
  broadcast(adminId: string, input: { title: string; body: string; audience: "ALL" | "USER" | "ADVERTISER" }) {
    return this.tx(() => {
      this.requireRole(adminId, "ADMIN");
      const title = input.title.trim();
      const body = input.body.trim();
      if (title.length < 3) throw new PlatformError("Title is too short");
      if (!body) throw new PlatformError("Write a message");
      const targets = this.db.users.filter((u) => u.status === "ACTIVE" && u.role !== "ADMIN" && (input.audience === "ALL" || u.role === input.audience));
      targets.forEach((u) => this.notify(u.id, "INFO", title, body));
      this.audit(adminId, "BROADCAST", input.audience, `${title} → ${targets.length} accounts`);
      return targets.length;
    });
  }

  rewardsFor(userId: string) {
    return this.db.rewards.filter((r) => r.userId === userId).sort((a, b) => b.createdAt - a.createdAt);
  }

  sessionsFor(userId: string) {
    return this.db.sessions.filter((s) => s.userId === userId);
  }

  // ───────────────────────── referrals ─────────────────────────

  referralOverview(userId: string) {
    const u = this.user(userId);
    const l1 = this.db.users.filter((x) => x.referredBy === u.id);
    const l1Ids = new Set(l1.map((x) => x.id));
    const l2 = this.db.users.filter((x) => x.referredBy && l1Ids.has(x.referredBy));
    const sum = (kind: Reward["kind"], status?: Reward["status"]) =>
      this.db.rewards.filter((r) => r.userId === u.id && r.kind === kind && (!status || r.status === status)).reduce((s, r) => s + r.amountMicro, 0);
    const views = (id: string) => this.db.sessions.filter((s) => s.userId === id && s.status === "COMPLETED").length;
    return {
      code: u.referralCode,
      rates: { l1: this.db.settings.level1Percent, l2: this.db.settings.level2Percent },
      level1: l1.map((x) => ({ username: x.username, joinedAt: x.createdAt, status: x.status, views: views(x.id) })),
      level2: l2.map((x) => ({ username: x.username, joinedAt: x.createdAt, status: x.status, views: views(x.id) })),
      earnings: {
        l1Released: sum("REFERRAL_L1", "RELEASED"), l1Pending: sum("REFERRAL_L1", "PENDING"),
        l2Released: sum("REFERRAL_L2", "RELEASED"), l2Pending: sum("REFERRAL_L2", "PENDING"),
      },
    };
  }

  // ───────────────────────── KYC ─────────────────────────

  submitKyc(userId: string, input: { legalName: string; country: string; documentType: KycSubmission["documentType"]; documentNumber: string }) {
    return this.tx(async () => {
      const u = this.requireRole(userId, "USER", "ADVERTISER");
      if (u.kycStatus === "PENDING") throw new PlatformError("Your verification is already under review");
      if (u.kycStatus === "APPROVED") throw new PlatformError("You are already verified");
      const doc = input.documentNumber.replace(/\s+/g, "").toUpperCase();
      if (input.legalName.trim().length < 3) throw new PlatformError("Enter your full legal name");
      if (!input.country.trim()) throw new PlatformError("Country is required");
      if (!/^[A-Z0-9]{6,20}$/.test(doc)) throw new PlatformError("Document number looks invalid");
      const docHash = await sha256(`kyc:${doc}`);
      const dup = this.db.kyc.find((k) => k.documentHash === docHash && k.userId !== u.id && k.status !== "REJECTED");
      if (dup) this.addFlag(u.id, "SHARED_DEVICE", 90, "Identity document already used by another account");
      this.db.kyc.unshift({
        id: uid("kyc"), userId: u.id, legalName: input.legalName.trim(), country: input.country.trim(),
        documentType: input.documentType, documentLast4: doc.slice(-4), documentHash: docHash, status: "PENDING", createdAt: this.now(),
      });
      u.kycStatus = "PENDING";
      this.notifyAdmins("KYC submitted", `${u.username} submitted identity verification`);
    });
  }

  kycFor(userId: string) {
    return this.db.kyc.find((k) => k.userId === userId);
  }

  // ───────────────────────── withdrawals ─────────────────────────

  requestWithdrawal(userId: string, input: { amountUsdt: number; network: Network; address: string }) {
    return this.tx(async () => {
      const u = this.requireRole(userId, "USER");
      if (u.kycStatus !== "APPROVED") throw new PlatformError("Complete identity verification before your first withdrawal");
      const amount = toMicro(input.amountUsdt);
      if (!Number.isFinite(input.amountUsdt) || amount <= 0) throw new PlatformError("Enter an amount");
      if (amount < toMicro(this.db.settings.minWithdrawalUsdt)) throw new PlatformError(`Minimum withdrawal is ${this.db.settings.minWithdrawalUsdt} USDT`);
      if (!isValidAddress(input.network, input.address)) throw new PlatformError(`That isn't a valid ${input.network} address`);
      if (this.db.withdrawals.some((w) => w.userId === u.id && w.status === "PENDING")) throw new PlatformError("You already have a withdrawal in review");
      const bal = this.userBalance(u.id);
      if (bal.available < amount) throw new PlatformError(`Only ${fmt(bal.available)} USDT is available`);
      const fee = Math.ceil((amount * this.tierOf(u).withdrawalFeePercent) / 100);
      const w: Withdrawal = {
        id: uid("wd"), userId: u.id, network: input.network, address: input.address.trim(), amountMicro: amount,
        feeMicro: fee, netMicro: amount - fee, status: "PENDING", createdAt: this.now(),
      };
      await this.post("WITHDRAWAL_REQUESTED", [
        { account: `user:${u.id}`, bucket: "available", delta: -amount },
        { account: `user:${u.id}`, bucket: "locked", delta: amount },
      ], `Withdrawal to ${w.address.slice(0, 8)}… (${w.network})`, w.id);
      this.db.withdrawals.unshift(w);
      this.notifyAdmins("Withdrawal requested", `${u.username} · ${fmt(amount)} USDT`);
      return w;
    });
  }

  withdrawalsFor(userId: string) {
    return this.db.withdrawals.filter((w) => w.userId === userId);
  }

  // ───────────────────────── advertiser ─────────────────────────

  createDeposit(advertiserId: string, input: { network: Network; amountUsdt: number }) {
    return this.tx(() => {
      const u = this.requireRole(advertiserId, "ADVERTISER");
      if (!(input.amountUsdt >= 5)) throw new PlatformError("Minimum deposit is 5 USDT");
      if (input.amountUsdt > 1_000_000) throw new PlatformError("Amount too large");
      const open = this.db.deposits.find((d) => d.advertiserId === u.id && d.status === "AWAITING_TX" && d.expiresAt > this.now());
      if (open) throw new PlatformError("Finish or cancel your open deposit first");
      const d: Deposit = {
        id: uid("dep"), advertiserId: u.id, network: input.network, amountMicro: toMicro(input.amountUsdt),
        platformAddress: this.db.settings.depositAddresses[input.network], status: "AWAITING_TX",
        expiresAt: this.now() + DEPOSIT_TTL, createdAt: this.now(),
      };
      this.db.deposits.unshift(d);
      return d;
    });
  }

  submitDepositTx(advertiserId: string, depositId: string, txHash: string) {
    return this.tx(() => {
      const d = this.db.deposits.find((x) => x.id === depositId && x.advertiserId === advertiserId);
      if (!d) throw new PlatformError("Deposit not found");
      if (d.status !== "AWAITING_TX") throw new PlatformError(`Deposit is ${d.status.toLowerCase()}`);
      if (d.expiresAt < this.now()) {
        d.status = "EXPIRED";
        throw new PlatformError("This deposit window expired. Start a new one.");
      }
      if (!isValidTxHash(d.network, txHash)) throw new PlatformError(`That isn't a valid ${d.network} transaction hash`);
      if (this.db.deposits.some((x) => x.txHash?.toLowerCase() === txHash.trim().toLowerCase())) throw new PlatformError("This transaction was already submitted");
      d.txHash = txHash.trim();
      d.status = "PENDING";
      this.notifyAdmins("Deposit to verify", `${fmt(d.amountMicro)} USDT on ${d.network}`);
    });
  }

  cancelDeposit(advertiserId: string, depositId: string) {
    return this.tx(() => {
      const d = this.db.deposits.find((x) => x.id === depositId && x.advertiserId === advertiserId);
      if (d && d.status === "AWAITING_TX") d.status = "EXPIRED";
    });
  }

  depositsFor(advertiserId: string) {
    return this.db.deposits.filter((d) => d.advertiserId === advertiserId);
  }

  campaignsFor(advertiserId: string) {
    return this.db.campaigns.filter((c) => c.advertiserId === advertiserId);
  }

  createCampaign(advertiserId: string, input: {
    title: string; headline: string; body: string; targetUrl: string; brandColor: string;
    youtube?: string; durationSeconds: number; cpvUsdt: number; budgetUsdt: number;
  }) {
    return this.tx(async () => {
      const u = this.requireRole(advertiserId, "ADVERTISER");
      const st = this.db.settings;
      if (input.title.trim().length < 3) throw new PlatformError("Title is too short");
      if (!input.headline.trim()) throw new PlatformError("Headline is required");
      let url: URL;
      try { url = new URL(input.targetUrl); } catch { throw new PlatformError("Target URL is invalid"); }
      if (url.protocol !== "https:") throw new PlatformError("Target URL must use https://");
      const dur = Math.round(input.durationSeconds);
      if (dur < st.minDurationSeconds || dur > st.maxDurationSeconds) throw new PlatformError(`Duration must be ${st.minDurationSeconds}–${st.maxDurationSeconds}s`);
      if (!(input.cpvUsdt >= st.minCpvUsdt)) throw new PlatformError(`CPV must be at least ${st.minCpvUsdt} USDT`);
      const cpv = toMicro(input.cpvUsdt);
      const budget = toMicro(input.budgetUsdt);
      if (budget < cpv * 10) throw new PlatformError("Budget must cover at least 10 views");
      const bal = this.userBalance(u.id);
      if (bal.adBalance < budget) throw new PlatformError(`Budget exceeds your balance (${fmt(bal.adBalance)} USDT). Deposit first.`);
      const youtubeId = input.youtube ? youtubeIdFrom(input.youtube) : undefined;
      if (input.youtube && !youtubeId) throw new PlatformError("Couldn't read that YouTube link");
      const c: Campaign = {
        id: uid("cmp"), advertiserId: u.id, title: input.title.trim(), headline: input.headline.trim(),
        body: input.body.trim(), targetUrl: url.toString(), brandColor: /^#[0-9a-f]{6}$/i.test(input.brandColor) ? input.brandColor : "#2563eb",
        youtubeId, durationSeconds: dur, cpvMicro: cpv, budgetMicro: budget, spentMicro: 0, validViews: 0, invalidViews: 0,
        status: st.campaignsRequireReview ? "PENDING_REVIEW" : "ACTIVE", createdAt: this.now(),
      };
      this.db.campaigns.unshift(c);
      await this.post("CAMPAIGN_FUNDED", [
        { account: `user:${u.id}`, bucket: "adBalance", delta: -budget },
        { account: `campaign:${c.id}`, bucket: "available", delta: budget },
      ], `Escrowed budget for "${c.title}"`, c.id);
      if (c.status === "PENDING_REVIEW") this.notifyAdmins("Campaign to review", `"${c.title}" by ${u.username}`);
      return c;
    });
  }

  setCampaignStatus(actorId: string, campaignId: string, status: "ACTIVE" | "PAUSED" | "CANCELLED") {
    return this.tx(async () => {
      const actor = this.requireRole(actorId, "ADVERTISER", "ADMIN");
      const c = this.db.campaigns.find((x) => x.id === campaignId);
      if (!c) throw new PlatformError("Campaign not found");
      if (actor.role === "ADVERTISER" && c.advertiserId !== actor.id) throw new PlatformError("Not your campaign");
      if (["COMPLETED", "REJECTED", "CANCELLED"].includes(c.status)) throw new PlatformError("Campaign is closed");
      if (c.status === "PENDING_REVIEW" && status === "ACTIVE" && actor.role !== "ADMIN") throw new PlatformError("Waiting for review");
      c.status = status;
      if (status === "CANCELLED") await this.refundCampaignRemainder(c, `Cancelled "${c.title}" — unused budget returned`);
      this.audit(actorId, `CAMPAIGN_${status}`, c.id);
    });
  }

  /** Move more of the advertiser's balance into a running campaign's escrow. */
  topUpCampaign(advertiserId: string, campaignId: string, usdt: number) {
    return this.tx(async () => {
      const a = this.requireRole(advertiserId, "ADVERTISER");
      const c = this.db.campaigns.find((x) => x.id === campaignId);
      if (!c || c.advertiserId !== a.id) throw new PlatformError("Campaign not found");
      if (!["ACTIVE", "PAUSED", "PENDING_REVIEW"].includes(c.status)) throw new PlatformError("Only running campaigns can be topped up");
      const amt = toMicro(usdt);
      if (!(amt >= c.cpvMicro * 10)) throw new PlatformError("Top up enough for at least 10 more views");
      if (this.userBalance(a.id).adBalance < amt) throw new PlatformError("Not enough ad balance. Add funds first.");
      await this.post("CAMPAIGN_FUNDED", [
        { account: `user:${a.id}`, bucket: "adBalance", delta: -amt },
        { account: `campaign:${c.id}`, bucket: "available", delta: amt },
      ], `Topped up "${c.title}"`, c.id);
      c.budgetMicro += amt;
      this.audit(a.id, "CAMPAIGN_TOPUP", c.id, `${fmt(amt, 2)} USDT`);
    });
  }

  /** Edit a campaign's creative. With review on, an edited campaign goes back to review. */
  updateCampaignCreative(advertiserId: string, campaignId: string, patch: { headline: string; body: string; brandColor: string; targetUrl: string }) {
    return this.tx(() => {
      const a = this.requireRole(advertiserId, "ADVERTISER");
      const c = this.db.campaigns.find((x) => x.id === campaignId);
      if (!c || c.advertiserId !== a.id) throw new PlatformError("Campaign not found");
      if (!["ACTIVE", "PAUSED", "PENDING_REVIEW"].includes(c.status)) throw new PlatformError("This campaign can't be edited");
      if (!patch.headline.trim()) throw new PlatformError("Headline is required");
      let url: URL;
      try { url = new URL(patch.targetUrl); } catch { throw new PlatformError("Target URL is invalid"); }
      if (url.protocol !== "https:") throw new PlatformError("Target URL must use https://");
      if (!/^#[0-9a-fA-F]{6}$/.test(patch.brandColor)) throw new PlatformError("Pick a brand colour");
      c.headline = patch.headline.trim().slice(0, 80);
      c.body = patch.body.trim().slice(0, 200);
      c.brandColor = patch.brandColor;
      c.targetUrl = url.toString();
      if (this.db.settings.campaignsRequireReview && c.status !== "PENDING_REVIEW") {
        c.status = "PENDING_REVIEW";
        c.rejectionReason = undefined;
        this.notifyAdmins("Campaign edited", `"${c.title}" changed and needs review.`);
      }
      this.audit(a.id, "CAMPAIGN_EDITED", c.id);
    });
  }

  advertiserReport(advertiserId: string) {
    const cs = this.campaignsFor(advertiserId);
    return {
      balance: this.userBalance(advertiserId).adBalance,
      escrowed: cs.reduce((s, c) => s + this.balance(`campaign:${c.id}`).available, 0),
      spent: cs.reduce((s, c) => s + c.spentMicro, 0),
      validViews: cs.reduce((s, c) => s + c.validViews, 0),
      invalidViews: cs.reduce((s, c) => s + c.invalidViews, 0),
      active: cs.filter((c) => c.status === "ACTIVE").length,
    };
  }

  // ───────────────────────── notifications ─────────────────────────

  notificationsFor(userId: string) {
    return this.db.notifications.filter((n) => n.userId === userId);
  }

  markRead(userId: string, id?: string) {
    return this.tx(() => {
      this.db.notifications.forEach((n) => { if (n.userId === userId && (!id || n.id === id)) n.read = true; });
    });
  }

  // ───────────────────────── admin ─────────────────────────

  solvency() {
    const map = this.balanceCache ?? (this.balanceCache = this.computeBalances());
    let liabilities = 0;
    let userRewards = 0;
    let escrow = 0;
    let advertiser = 0;
    for (const [acct, b] of map) {
      if (acct.startsWith("user:")) {
        userRewards += b.available + b.pending + b.locked;
        advertiser += b.adBalance;
      } else if (acct.startsWith("campaign:")) escrow += b.available;
    }
    liabilities = userRewards + escrow + advertiser;
    const chain = map.get("external:chain") ?? EMPTY_BAL();
    const reserves = -chain.available; // net USDT held = deposits in − payouts out
    const revenue = (map.get("platform:revenue")?.available ?? 0);
    const fees = (map.get("platform:fees")?.available ?? 0);
    const deposited = this.db.deposits.filter((d) => d.status === "APPROVED").reduce((s, d) => s + d.amountMicro, 0);
    const paidOut = this.db.withdrawals.filter((w) => w.status === "COMPLETED").reduce((s, w) => s + w.netMicro, 0);
    const ratio = liabilities === 0 ? Infinity : reserves / liabilities;
    return { reserves, liabilities, userRewards, escrow, advertiser, revenue, fees, deposited, paidOut, ratio, solvent: ratio >= 1 };
  }

  adminLists() {
    const name = (id: string) => this.db.users.find((u) => u.id === id)?.username ?? "unknown";
    return {
      deposits: this.db.deposits.map((d) => ({ ...d, who: name(d.advertiserId) })),
      withdrawals: this.db.withdrawals.map((w) => ({ ...w, who: name(w.userId) })),
      kyc: this.db.kyc.map((k) => ({ ...k, who: name(k.userId) })),
      fraud: this.db.fraud.map((f) => ({ ...f, who: name(f.userId) })),
      campaigns: this.db.campaigns.map((c) => ({ ...c, who: name(c.advertiserId), escrow: this.balance(`campaign:${c.id}`).available })),
      users: this.db.users.map((u) => ({ ...this.publicUser(u), tier: this.tierOf(u).name, balance: this.userBalance(u.id) })),
      audit: this.db.audit.map((a) => ({ ...a, who: name(a.actorId) })),
      ledger: [...this.db.ledger].reverse(),
    };
  }

  reviewDeposit(adminId: string, depositId: string, approve: boolean, note: string) {
    return this.tx(async () => {
      this.requireRole(adminId, "ADMIN");
      const d = this.db.deposits.find((x) => x.id === depositId);
      if (!d || d.status !== "PENDING") throw new PlatformError("Deposit is not awaiting review");
      d.adminNote = note.trim() || undefined;
      if (approve) {
        d.status = "APPROVED";
        await this.post("ADVERTISER_DEPOSIT", [
          { account: "external:chain", bucket: "available", delta: -d.amountMicro },
          { account: `user:${d.advertiserId}`, bucket: "adBalance", delta: d.amountMicro },
        ], `${fmt(d.amountMicro)} USDT ${d.network} deposit verified on-chain`, d.id);
        this.notify(d.advertiserId, "TRANSACTION", "Deposit credited", `${fmt(d.amountMicro)} USDT added to your ad balance.`);
      } else {
        d.status = "REJECTED";
        this.notify(d.advertiserId, "WARNING", "Deposit rejected", note || "We couldn't verify this transaction.");
      }
      this.audit(adminId, approve ? "DEPOSIT_APPROVED" : "DEPOSIT_REJECTED", d.id, note);
    });
  }

  reviewWithdrawal(adminId: string, id: string, decision: { approve: true; txHash: string } | { approve: false; reason: string }) {
    return this.tx(async () => {
      this.requireRole(adminId, "ADMIN");
      const w = this.db.withdrawals.find((x) => x.id === id);
      if (!w || w.status !== "PENDING") throw new PlatformError("Withdrawal is not pending");
      if (decision.approve) {
        if (!isValidTxHash(w.network, decision.txHash)) throw new PlatformError(`Enter a valid ${w.network} transaction hash`);
        const s = this.solvency();
        if (this.db.settings.solvencyBreaker && s.reserves < w.netMicro) {
          throw new PlatformError("Solvency circuit breaker: reserves can't cover this payout");
        }
        await this.post("WITHDRAWAL_COMPLETED", [
          { account: `user:${w.userId}`, bucket: "locked", delta: -w.amountMicro },
          { account: "external:chain", bucket: "available", delta: w.netMicro },
          { account: "platform:fees", bucket: "available", delta: w.feeMicro },
        ], `Payout broadcast ${decision.txHash.slice(0, 12)}…`, w.id);
        w.status = "COMPLETED";
        w.txHash = decision.txHash.trim();
        this.notify(w.userId, "TRANSACTION", "Withdrawal sent", `${fmt(w.netMicro)} USDT sent on ${w.network}.`);
      } else {
        if (!decision.reason.trim()) throw new PlatformError("Give a reason so the user knows what to fix");
        await this.post("WITHDRAWAL_REJECTED", [
          { account: `user:${w.userId}`, bucket: "locked", delta: -w.amountMicro },
          { account: `user:${w.userId}`, bucket: "available", delta: w.amountMicro },
        ], "Withdrawal rejected — funds returned", w.id);
        w.status = "REJECTED";
        w.adminNote = decision.reason.trim();
        this.notify(w.userId, "WARNING", "Withdrawal rejected", decision.reason.trim());
      }
      w.processedAt = this.now();
      this.audit(adminId, decision.approve ? "WITHDRAWAL_COMPLETED" : "WITHDRAWAL_REJECTED", w.id);
    });
  }

  reviewKyc(adminId: string, id: string, approve: boolean, note: string) {
    return this.tx(() => {
      this.requireRole(adminId, "ADMIN");
      const k = this.db.kyc.find((x) => x.id === id);
      if (!k || k.status !== "PENDING") throw new PlatformError("Submission is not pending");
      if (!approve && !note.trim()) throw new PlatformError("Give a reason for rejection");
      k.status = approve ? "APPROVED" : "REJECTED";
      k.reviewNote = note.trim() || undefined;
      k.reviewedAt = this.now();
      const u = this.user(k.userId);
      u.kycStatus = k.status;
      this.notify(u.id, approve ? "SUCCESS" : "WARNING", approve ? "Identity verified" : "Verification rejected",
        approve ? "You can now withdraw your rewards." : note.trim());
      this.audit(adminId, approve ? "KYC_APPROVED" : "KYC_REJECTED", u.id, note);
    });
  }

  reviewCampaign(adminId: string, id: string, approve: boolean, reason: string) {
    return this.tx(async () => {
      this.requireRole(adminId, "ADMIN");
      const c = this.db.campaigns.find((x) => x.id === id);
      if (!c || c.status !== "PENDING_REVIEW") throw new PlatformError("Campaign is not awaiting review");
      if (approve) {
        c.status = "ACTIVE";
        this.notify(c.advertiserId, "SUCCESS", "Campaign approved", `"${c.title}" is now live.`);
      } else {
        if (!reason.trim()) throw new PlatformError("Give a reason for rejection");
        c.status = "REJECTED";
        c.rejectionReason = reason.trim();
        await this.refundCampaignRemainder(c, `Rejected "${c.title}" — budget returned`);
        this.notify(c.advertiserId, "WARNING", "Campaign rejected", reason.trim());
      }
      this.audit(adminId, approve ? "CAMPAIGN_APPROVED" : "CAMPAIGN_REJECTED", c.id, reason);
    });
  }

  resolveFraud(adminId: string, id: string, confirm: boolean) {
    return this.tx(async () => {
      this.requireRole(adminId, "ADMIN");
      const f = this.db.fraud.find((x) => x.id === id);
      if (!f || f.status !== "OPEN") throw new PlatformError("Flag is not open");
      f.status = confirm ? "CONFIRMED" : "DISMISSED";
      if (confirm) {
        // Cancel pending rewards and return them to the campaigns that paid for them.
        const pend = this.db.rewards.filter((r) => r.userId === f.userId && r.status === "PENDING");
        const byCampaign = new Map<string, number>();
        const bonuses = pend.filter((r) => r.kind === "STREAK_BONUS").reduce((s, r) => s + r.amountMicro, 0);
        if (bonuses > 0) {
          await this.post("REWARD_CANCELLED", [
            { account: `user:${f.userId}`, bucket: "pending", delta: -bonuses },
            { account: "platform:revenue", bucket: "available", delta: bonuses },
          ], "Pending streak bonuses voided after fraud review", f.id);
        }
        pend.filter((r) => r.kind !== "STREAK_BONUS").forEach((r) => byCampaign.set(r.campaignId, (byCampaign.get(r.campaignId) ?? 0) + r.amountMicro));
        for (const [cid, amt] of byCampaign) {
          const c = this.db.campaigns.find((x) => x.id === cid);
          const target = c && ["ACTIVE", "PAUSED", "PENDING_REVIEW"].includes(c.status) ? `campaign:${cid}` : `user:${c?.advertiserId}`;
          await this.post("REWARD_CANCELLED", [
            { account: `user:${f.userId}`, bucket: "pending", delta: -amt },
            { account: target, bucket: target.startsWith("campaign:") ? "available" : "adBalance", delta: amt },
          ], "Pending rewards voided after fraud review — returned to advertiser", f.id);
        }
        pend.forEach((r) => (r.status = "CANCELLED"));
        this.user(f.userId).status = "SUSPENDED";
        this.notify(f.userId, "ALERT", "Account suspended", "Our review found activity that breaks the viewing rules.");
      }
      this.audit(adminId, confirm ? "FRAUD_CONFIRMED" : "FRAUD_DISMISSED", f.userId, f.detail);
    });
  }

  setUserStatus(adminId: string, userId: string, status: "ACTIVE" | "SUSPENDED") {
    return this.tx(() => {
      this.requireRole(adminId, "ADMIN");
      if (adminId === userId) throw new PlatformError("You can't change your own status");
      const u = this.user(userId);
      u.status = status;
      this.audit(adminId, `USER_${status}`, userId);
    });
  }

  updateSettings(adminId: string, patch: Partial<Settings>) {
    return this.tx(() => {
      this.requireRole(adminId, "ADMIN");
      const next = { ...this.db.settings, ...patch };
      if (next.userRewardPercent + next.level1Percent + next.level2Percent > 100) {
        throw new PlatformError("Viewer + referral shares can't exceed 100% of CPV");
      }
      for (const k of ["userRewardPercent", "level1Percent", "level2Percent", "reviewWindowHours", "minWithdrawalUsdt", "minCpvUsdt"] as const) {
        if (!(Number(next[k]) >= 0)) throw new PlatformError(`${k} must be a positive number`);
      }
      this.db.settings = next;
      this.audit(adminId, "SETTINGS_UPDATED", undefined, Object.keys(patch).join(", "));
    });
  }

  // ───────────────────────── demo tools ─────────────────────────

  async timeTravel(adminId: string, hours: number) {
    await this.tx(() => {
      this.requireRole(adminId, "ADMIN");
      this.db.clockOffsetMs += hours * HOUR;
      this.audit(adminId, "DEMO_TIME_TRAVEL", undefined, `+${hours}h`);
    });
    return this.tickJobs();
  }

  /**
   * Erase the workspace. Locally that wipes this browser; with a shared
   * database it wipes the shared workspace for everyone (admins only).
   */
  async resetDemo(actorId?: string) {
    if (this.remote) {
      if (!actorId) throw new PlatformError("Only an admin can reset the shared database");
      this.requireRole(actorId, "ADMIN");
      await this.queue;
      await this.remote.reset();
      this.storage.removeItem(CLOUD_CACHE_KEY);
    }
    this.storage.removeItem(DB_KEY);
    this.storage.removeItem(SESSION_KEY);
  }

  exportJSON(): string {
    return JSON.stringify(this.db, null, 2);
  }
}
