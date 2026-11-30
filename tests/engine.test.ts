import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryStorage, Platform } from "../lib/engine/platform.ts";
import { DEMO_ACCOUNTS } from "../lib/engine/seed.ts";
import { toMicro } from "../lib/engine/util.ts";
import type { DB } from "../lib/engine/types.ts";

const shift = (p: Platform, ms: number) => { (p.raw() as DB).clockOffsetMs += ms; };

async function boot() {
  const p = new Platform(new MemoryStorage());
  await p.ready;
  await p.tickJobs();
  return p;
}

test("seed builds a balanced, hash-valid ledger", async () => {
  const p = await boot();
  const v = await p.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
  assert.equal(v.netSum, 0);
  const s = p.solvency();
  assert.ok(s.solvent);
  assert.equal(s.reserves, toMicro(500));
});

test("full viewer → referral → KYC → withdrawal → payout flow", async () => {
  const p = await boot();
  const admin = await p.login(DEMO_ACCOUNTS[0].email, DEMO_ACCOUNTS[0].password);
  const alice = p.raw().users.find((u) => u.username === "alice")!;

  // Register dave under alice's code and verify OTP
  const reg = await p.register({ name: "Dave", email: "dave@x.io", phone: "+94771234567", username: "dave", password: "Dave#Pass123", referralCode: alice.referralCode, role: "USER" });
  await assert.rejects(p.verifyOtp("dave@x.io", "000000x"));
  assert.equal(p.raw().users.find((u) => u.username === "dave")!.otp!.attempts, 1, "attempt counter persisted");
  await p.verifyOtp("dave@x.io", reg.demoOtp);
  const dave = await p.login("dave", "Dave#Pass123");

  // Watch an ad properly
  const feed = p.feed(dave.id);
  const ad = feed.ads[0];
  const s = await p.startView(dave.id, ad.id);
  await assert.rejects(p.startView(dave.id, feed.ads[1].id), /current ad/);
  shift(p, s.durationSeconds * 1000);
  const res = await p.completeView(dave.id, s.token, { visibleSeconds: s.durationSeconds, hiddenSeconds: 0 });
  assert.equal(res.ok, true);
  assert.ok(p.userBalance(dave.id).pending > 0);
  assert.ok(p.userBalance(alice.id).pending > 0, "L1 got commission");

  // Cheating view: hidden tab
  const s2 = await p.startView(dave.id, feed.ads[1].id);
  shift(p, s2.durationSeconds * 1000);
  const bad = await p.completeView(dave.id, s2.token, { visibleSeconds: 2, hiddenSeconds: s2.durationSeconds - 2 });
  assert.equal(bad.ok, false);

  // Release after 48h
  shift(p, 49 * 3600_000);
  await p.tickJobs();
  assert.equal(p.userBalance(dave.id).pending, 0);
  assert.ok(p.userBalance(dave.id).available > 0);

  // alice withdraws (seeded KYC approved). Top her up via many views is slow; check min rule.
  await assert.rejects(p.requestWithdrawal(alice.id, { amountUsdt: 1, network: "TRC-20", address: "T" + "a".repeat(33) }), /Minimum/);

  // Give alice funds via admin-less path: simulate by many seeded rewards is heavy — use dave + KYC
  await assert.rejects(p.requestWithdrawal(dave.id, { amountUsdt: 10, network: "TRC-20", address: "T" + "a".repeat(33) }), /identity/);
  await p.submitKyc(dave.id, { legalName: "Dave Smith", country: "LK", documentType: "PASSPORT", documentNumber: "N1234567" });
  const k = p.raw().kyc.find((x) => x.userId === dave.id)!;
  await p.reviewKyc(admin.id, k.id, true, "");
  await assert.rejects(p.requestWithdrawal(dave.id, { amountUsdt: 10, network: "TRC-20", address: "T" + "a".repeat(33) }), /available/);

  const v = await p.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
});

test("advertiser deposit → campaign review → admin payout with breaker", async () => {
  const p = await boot();
  const admin = await p.login(DEMO_ACCOUNTS[0].email, DEMO_ACCOUNTS[0].password);
  const brand = p.raw().users.find((u) => u.role === "ADVERTISER")!;
  const d = await p.createDeposit(brand.id, { network: "BEP-20", amountUsdt: 100 });
  await assert.rejects(p.submitDepositTx(brand.id, d.id, "abc"), /valid/);
  await p.submitDepositTx(brand.id, d.id, "0x" + "1".repeat(64));
  await p.reviewDeposit(admin.id, d.id, true, "ok");
  const before = p.userBalance(brand.id).adBalance;
  const c = await p.createCampaign(brand.id, { title: "Test campaign", headline: "Hi", body: "", targetUrl: "https://example.com", brandColor: "#123456", durationSeconds: 10, cpvUsdt: 1, budgetUsdt: 20 });
  assert.equal(c.status, "PENDING_REVIEW");
  assert.equal(p.userBalance(brand.id).adBalance, before - toMicro(20));
  await p.reviewCampaign(admin.id, c.id, false, "Misleading");
  assert.equal(p.userBalance(brand.id).adBalance, before, "refunded on reject");

  // Big CPV campaign so a viewer can reach a withdrawal quickly
  const c2 = await p.createCampaign(brand.id, { title: "Rich campaign", headline: "Hi", body: "", targetUrl: "https://example.com", brandColor: "#123456", durationSeconds: 10, cpvUsdt: 5, budgetUsdt: 50 });
  await p.reviewCampaign(admin.id, c2.id, true, "");
  const alice = p.raw().users.find((u) => u.username === "alice")!;
  for (let i = 0; i < 5; i++) {
    const s = await p.startView(alice.id, c2.id);
    shift(p, 11_000);
    const r = await p.completeView(alice.id, s.token, { visibleSeconds: 11, hiddenSeconds: 0 });
    assert.equal(r.ok, true);
  }
  shift(p, 49 * 3600_000);
  await p.tickJobs();
  assert.ok(p.userBalance(alice.id).available >= toMicro(12.5));
  const w = await p.requestWithdrawal(alice.id, { amountUsdt: 12, network: "ERC-20", address: "0x" + "a".repeat(40) });
  assert.equal(p.userBalance(alice.id).locked, toMicro(12));
  await p.reviewWithdrawal(admin.id, w.id, { approve: true, txHash: "0x" + "b".repeat(64) });
  assert.equal(p.userBalance(alice.id).locked, 0);
  const s = p.solvency();
  assert.ok(s.solvent, `ratio ${s.ratio}`);
  const v = await p.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
});

test("tampering with a ledger entry is detected", async () => {
  const p = await boot();
  (p.raw() as DB).ledger[2].postings[0].delta += 1;
  const v = await p.verifyLedger();
  assert.equal(v.ok, false);
});

test("login lockout after 5 bad passwords", async () => {
  const p = await boot();
  for (let i = 0; i < 5; i++) await assert.rejects(p.login("alice", "wrong"));
  await assert.rejects(p.login(DEMO_ACCOUNTS[2].email, DEMO_ACCOUNTS[2].password), /Too many/);
});
