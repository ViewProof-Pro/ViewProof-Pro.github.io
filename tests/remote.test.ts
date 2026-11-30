import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryStorage, Platform } from "../lib/engine/platform.ts";
import type { RemoteStore, SaveResult } from "../lib/engine/remote.ts";
import { DEMO_ACCOUNTS } from "../lib/engine/seed.ts";
import type { DB } from "../lib/engine/types.ts";

/** In-memory stand-in for the Supabase table + vp_save/vp_reset functions. */
function fakeRemote() {
  let row: { rev: number; data: DB } | null = null;
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
  const store: RemoteStore & { saves: number; down: boolean } = {
    label: "fake.supabase.co",
    saves: 0,
    down: false,
    async load() {
      if (store.down) throw new Error("offline");
      return row ? clone(row) : null;
    },
    async head() {
      if (store.down) throw new Error("offline");
      return row?.rev ?? 0;
    },
    async save(expected, data): Promise<SaveResult> {
      if (store.down) throw new Error("offline");
      const cur = row?.rev ?? 0;
      if (cur !== expected) return { ok: false, rev: cur, data: row ? clone(row.data) : null };
      row = { rev: cur + 1, data: clone(data) };
      store.saves++;
      return { ok: true, rev: row.rev };
    },
    async reset() {
      row = null;
    },
  };
  return store;
}

const [ADMIN, BRAND, ALICE] = DEMO_ACCOUNTS;

test("two browsers share one workspace through the database", async () => {
  const remote = fakeRemote();
  const a = new Platform(new MemoryStorage(), { remote });
  await a.ready;
  const b = new Platform(new MemoryStorage(), { remote });
  await b.ready;
  assert.equal(a.raw().users.length, b.raw().users.length, "second browser loads, not re-seeds");
  assert.equal(a.dbStatus().state, "ok");

  // Browser A registers a user; browser B sees it after syncing.
  const before = b.raw().users.length;
  await a.register({ name: "Dee", email: "dee@example.com", phone: "+1 555 0100", username: "dee", password: "Dee#Pass123", role: "USER" });
  await b.sync();
  assert.equal(b.raw().users.length, before + 1);
});

test("a stale browser retries on the latest data instead of overwriting it", async () => {
  const remote = fakeRemote();
  const a = new Platform(new MemoryStorage(), { remote });
  await a.ready;
  const b = new Platform(new MemoryStorage(), { remote });
  await b.ready;

  await a.register({ name: "Eve", email: "eve@example.com", phone: "+1 555 0101", username: "eve", password: "Eve#Pass123", role: "USER" });
  // B hasn't synced; its write must be rebased onto A's, keeping both.
  await b.register({ name: "Fay", email: "fay@example.com", phone: "+1 555 0102", username: "fay", password: "Fay#Pass123", role: "USER" });
  await a.sync();
  const names = a.raw().users.map((u) => u.username);
  assert.ok(names.includes("eve") && names.includes("fay"), names.join(","));
  // Rules run against the latest data: B can't take a username A already took.
  await assert.rejects(
    b.register({ name: "Eve2", email: "eve2@example.com", phone: "+1 555 0103", username: "eve", password: "Eve#Pass123", role: "USER" }),
    /Username taken/,
  );
  const v = await a.verifyLedger();
  assert.equal(v.ok, true, v.problems.join("; "));
});

test("failed saves roll back and report the error", async () => {
  const remote = fakeRemote();
  const a = new Platform(new MemoryStorage(), { remote });
  await a.ready;
  const count = a.raw().users.length;
  remote.down = true;
  await assert.rejects(a.register({ name: "Gus", email: "gus@example.com", phone: "+1 555 0104", username: "gus", password: "Gus#Pass123", role: "USER" }));
  assert.equal(a.raw().users.length, count);
  assert.equal(a.dbStatus().state, "error");
  remote.down = false;
  await a.sync();
  assert.equal(a.dbStatus().state, "ok");
});

test("only admins can reset the shared database", async () => {
  const remote = fakeRemote();
  const a = new Platform(new MemoryStorage(), { remote });
  await a.ready;
  const brand = await a.login(BRAND.email, BRAND.password);
  await assert.rejects(a.resetDemo(brand.id), /access/);
  await assert.rejects(a.resetDemo(), /admin/);
  const admin = await a.login(ADMIN.email, ADMIN.password);
  await a.resetDemo(admin.id);
  assert.equal(await remote.head(), 0);
  // The next visitor re-creates a fresh seeded workspace.
  const c = new Platform(new MemoryStorage(), { remote });
  await c.ready;
  assert.ok(c.raw().users.some((u) => u.email === ALICE.email));
  assert.ok((await remote.head()) >= 1);
});
