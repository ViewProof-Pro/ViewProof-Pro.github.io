import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryStorage, Platform } from "../lib/engine/platform.ts";
import { DEMO_ACCOUNTS } from "../lib/engine/seed.ts";
import type { DB } from "../lib/engine/types.ts";

const shift = (p: Platform, ms: number) => { (p.raw() as DB).clockOffsetMs += ms; };
const DAY = 86_400_000;
const [ADMIN, BRAND, ALICE] = DEMO_ACCOUNTS;

async function boot(storage = new MemoryStorage()) {
  const p = new Platform(storage);
  await p.ready;
  return p;
}

async function watchOne(p: Platform, userId: string, i = 0) {
  const ad = p.feed(userId).ads[i];
  const s = await p.startView(userId, ad.id);
  shift(p, s.durationSeconds * 1000);
  return p.completeView(userId, s.token, { visibleSeconds: s.durationSeconds, hiddenSeconds: 0 });
}

test("password reset: wrong code counts, right code resets and signs out everywhere", async () => {
  const storage = new MemoryStorage();
  const p = await boot(storage);
  const alice = await p.login(ALICE.email, ALICE.password);
  assert.equal(p.currentUserId(), alice.id);

  const none = await p.requestPasswordReset("nobody@example.com");
  assert.equal(none.demoCode, null, "unknown email gives no code but no error");

  const { demoCode } = await p.requestPasswordReset(ALICE.email);
  assert.ok(demoCode && /^\d{6}$/.test(demoCode));
  await assert.rejects(p.resetPassword(ALICE.email, "000000", "New#Pass1234"), /Incorrect/);
  await assert.rejects(p.resetPassword(ALICE.email, demoCode!, "weak"), /Password needs/);
  await p.resetPassword(ALICE.email, demoCode!, "New#Pass1234");
  assert.equal(p.currentUserId(), null, "existing session revoked");
  await assert.rejects(p.login(ALICE.email, ALICE.password), /Invalid/);
  await p.login(ALICE.email, "New#Pass1234");
  await assert.rejects(p.resetPassword(ALICE.email, demoCode!, "Other#Pass1234"), /No reset/);
});

test("log out everywhere keeps this device and ends others", async () => {
  // Two "devices" sharing one database: same remote state, separate session storage.
  const p = await boot();
  const alice = await p.login(ALICE.email, ALICE.password);
  const otherDevice = new MemoryStorage();
  otherDevice.setItem("viewproof:session", JSON.stringify({ userId: alice.id, expiresAt: Date.now() + DAY, epoch: 0 }));
  const peek = (s: MemoryStorage) => {
    const real = (p as unknown as { storage: MemoryStorage }).storage;
    (p as unknown as { storage: MemoryStorage }).storage = s;
    const id = p.currentUserId();
    (p as unknown as { storage: MemoryStorage }).storage = real;
    return id;
  };
  assert.equal(peek(otherDevice), alice.id);
  await p.logoutEverywhere(alice.id);
  assert.equal(p.currentUserId(), alice.id, "this device stays signed in");
  assert.equal(peek(otherDevice), null, "other device signed out");
});

test("change password keeps current session", async () => {
  const p = await boot();
  const alice = await p.login(ALICE.email, ALICE.password);
  await p.changePassword(alice.id, ALICE.password, "Changed#Pass99");
  assert.equal(p.currentUserId(), alice.id);
});

test("avatar accepts small images only", async () => {
  const p = await boot();
  const alice = await p.login(ALICE.email, ALICE.password);
  await p.setAvatar(alice.id, "data:image/png;base64,iVBORw0KGgo=");
  assert.ok(p.currentUser()!.avatar);
  await assert.rejects(p.setAvatar(alice.id, "javascript:alert(1)"), /Unsupported/);
  await assert.rejects(p.setAvatar(alice.id, "data:image/png;base64," + "A".repeat(50_000)), /too large/);
  await p.setAvatar(alice.id, null);
  assert.equal(p.currentUser()!.avatar, undefined);
  assert.equal("passwordHash" in p.currentUser()!, false);
  assert.equal("reset" in p.currentUser()!, false);
});

test("daily streak grows, resets after a gap, and pays milestone bonus from revenue", async () => {
  const p = await boot();
  const bob = await p.login("bob@viewproof.demo", "Viewer#ViewProof1");
  (p.raw() as DB).users.find((u) => u.id === bob.id)!.streak = undefined;
  const revenueBefore = p.solvency().revenue;

  for (let day = 1; day <= 3; day++) {
    const r = await watchOne(p, bob.id);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.streakDays, day);
    if (r.ok && day === 3) assert.equal(r.bonusMicro, 50_000, "3-day bonus 0.05 USDT");
    // A second view the same day doesn't advance the streak.
    if (day === 1) {
      const again = await watchOne(p, bob.id, 1);
      if (again.ok) assert.equal(again.streakDays, 1);
    }
    shift(p, DAY);
  }
  assert.ok(p.rewardsFor(bob.id).some((r) => r.kind === "STREAK_BONUS"));
  assert.ok(p.solvency().revenue > 0 && p.solvency().revenue < revenueBefore + 10_000_000);

  shift(p, 2 * DAY); // missed a day
  assert.equal(p.streakFor(bob.id).days, 0);
  const r = await watchOne(p, bob.id);
  if (r.ok) assert.equal(r.streakDays, 1);
  assert.equal(p.streakFor(bob.id).best, 3);

  const v = await p.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
});

test("fraud confirmation voids streak bonuses back to platform revenue", async () => {
  const p = await boot();
  const admin = await p.login(ADMIN.email, ADMIN.password);
  const bob = p.raw().users.find((u) => u.username === "bob")!;
  bob.streak = { days: 2, lastDay: new Date(p.now()).setHours(0, 0, 0, 0) - DAY, best: 2 };
  const r = await watchOne(p, bob.id);
  assert.ok(r.ok && r.bonusMicro > 0);
  (p.raw() as DB).fraud.push({ id: "fr_test", userId: bob.id, kind: "VELOCITY", riskScore: 90, detail: "test", status: "OPEN", createdAt: p.now() });
  await p.resolveFraud(admin.id, "fr_test", true);
  assert.equal(p.userBalance(bob.id).pending, 0);
  const v = await p.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
});

test("leaderboard ranks by views and masks other names", async () => {
  const p = await boot();
  const alice = p.raw().users.find((u) => u.username === "alice")!;
  const lb = p.leaderboard(7, alice.id);
  assert.ok(lb.top.length >= 2);
  assert.equal(lb.top[0].rank, 1);
  const me = lb.top.find((r) => r.isMe)!;
  assert.equal(me.name, "@alice");
  const other = lb.top.find((r) => !r.isMe)!;
  assert.ok(other.name.includes("•"), other.name);
});

test("analytics series line up with history", async () => {
  const p = await boot();
  const alice = p.raw().users.find((u) => u.username === "alice")!;
  const series = p.earningsSeries(alice.id, 14);
  assert.equal(series.length, 14);
  assert.ok(series.reduce((s, d) => s + d.micro, 0) > 0);
  const c = p.raw().campaigns[0];
  const camp = p.campaignSeries(c.id, 14);
  assert.equal(camp.length, 14);
  const plat = p.platformSeries(14);
  assert.ok(plat.some((d) => d.revenue > 0));
  const k = p.adminKpis();
  assert.equal(k.users, 3);
  assert.equal(k.advertisers, 1);
});

test("advertiser tops up and edits a campaign (edit returns it to review)", async () => {
  const p = await boot();
  const brand = await p.login(BRAND.email, BRAND.password);
  const c = p.campaignsFor(brand.id)[0];
  const before = c.budgetMicro;
  const bal = p.userBalance(brand.id).adBalance;
  await assert.rejects(p.topUpCampaign(brand.id, c.id, 0.01), /at least 10/);
  await assert.rejects(p.topUpCampaign(brand.id, c.id, 100_000), /Not enough/);
  await p.topUpCampaign(brand.id, c.id, 50);
  assert.equal(p.campaign(c.id)!.budgetMicro, before + 50_000_000);
  assert.equal(p.userBalance(brand.id).adBalance, bal - 50_000_000);

  await assert.rejects(p.updateCampaignCreative(brand.id, c.id, { headline: "New", body: "", brandColor: "#123456", targetUrl: "http://x.com" }), /https/);
  await p.updateCampaignCreative(brand.id, c.id, { headline: "Fresh headline", body: "Body", brandColor: "#123456", targetUrl: "https://example.com/new" });
  assert.equal(p.campaign(c.id)!.headline, "Fresh headline");
  assert.equal(p.campaign(c.id)!.status, "PENDING_REVIEW");
  const v = await p.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
});

test("broadcast reaches the chosen audience; notifications can be deleted and cleared", async () => {
  const p = await boot();
  const admin = await p.login(ADMIN.email, ADMIN.password);
  const n = await p.broadcast(admin.id, { title: "Maintenance tonight", body: "Back at 2am.", audience: "USER" });
  assert.equal(n, 3);
  const alice = p.raw().users.find((u) => u.username === "alice")!;
  const brand = p.raw().users.find((u) => u.role === "ADVERTISER")!;
  assert.ok(p.notificationsFor(alice.id).some((x) => x.title === "Maintenance tonight"));
  assert.ok(!p.notificationsFor(brand.id).some((x) => x.title === "Maintenance tonight"));
  await assert.rejects(p.broadcast(alice.id, { title: "Hi there", body: "x", audience: "ALL" }), /access/);

  const first = p.notificationsFor(alice.id)[0];
  await p.deleteNotification(alice.id, first.id);
  assert.ok(!p.notificationsFor(alice.id).some((x) => x.id === first.id));
  await p.clearNotifications(alice.id);
  assert.equal(p.notificationsFor(alice.id).length, 0);
});
