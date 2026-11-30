# ViewProof

**Verified views, provable rewards.** An advertiser-funded rewarded-attention platform, rebuilt from the
"AdsWatch" Express + Vite project as a Next.js static site that deploys entirely on GitHub Pages.

Advertisers deposit USDT and escrow a budget per campaign. Viewers watch ads with the tab in view; each
verified view pays one cost-per-view (CPV), split 50% viewer / 5% inviter / 2% second-level inviter /
remainder platform. Every balance change is a double-entry ledger entry, SHA-256 hash-chained and
re-verifiable from the admin console.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # engine tests (Node 22+)
npm run build      # static export → ./out
```

## Deploy to GitHub Pages

This repository is a GitHub Pages **user site** (`viewproof-pro.github.io`), so the site is served from
the root: **https://viewproof-pro.github.io/**.

1. **Settings → Pages → Build and deployment → Source: GitHub Actions** (one time).
2. Merge to `main` (or run the workflow by hand: **Actions → Deploy ViewProof to GitHub Pages → Run workflow**).
3. The workflow in `.github/workflows/deploy.yml` type-checks, runs the tests, builds (no base path for
   `<user>.github.io`, `/<repo>` for project sites) and publishes `out/`. It takes about 2 minutes.

For a custom domain, add `public/CNAME` and set `NEXT_PUBLIC_BASE_PATH` to empty in the workflow.

## Database (optional, recommended)

Without a database every visitor gets a **private workspace in their own browser** (`localStorage`), so an
account registered on your phone doesn't exist on your laptop. Connect a free Supabase (Postgres) database
and everyone shares one workspace instead.

1. **Create the database.** Sign in at [supabase.com](https://supabase.com) → **New project** → pick a name,
   a database password and a region near your users → **Create**. Wait ~2 minutes for it to start.
2. **Create the table.** In the project: **SQL Editor → New query**, paste all of
   [`supabase/schema.sql`](supabase/schema.sql), click **Run**. It should say "Success. No rows returned".
3. **Copy the connection details.** **Project Settings → API** (or **Connect → App frameworks**):
   - **Project URL**, e.g. `https://abcdefghijkl.supabase.co`
   - **anon / public key** (also called *publishable key*). Never use the `service_role` / secret key.
4. **Add them to GitHub.** In this repository: **Settings → Secrets and variables → Actions → Variables tab
   → New repository variable**, twice:

   | Name                | Value                     |
   |---------------------|---------------------------|
   | `SUPABASE_URL`      | the Project URL           |
   | `SUPABASE_ANON_KEY` | the anon / publishable key |

   (Optional: `SUPABASE_WORKSPACE` to keep several separate workspaces in one database; default `main`.)
5. **Redeploy.** **Actions → Deploy ViewProof to GitHub Pages → Run workflow**. The **Check database
   connection** step tests the database and writes the result at the top of the run summary:

   | Result            | Meaning / fix                                                              |
   |-------------------|----------------------------------------------------------------------------|
   | `CONNECTED`       | All good.                                                                  |
   | `TABLE MISSING`   | Run `supabase/schema.sql` in the SQL Editor of *that* project.             |
   | `KEY REJECTED`    | `SUPABASE_ANON_KEY` is wrong: use the anon / publishable key.              |
   | `UNREACHABLE`     | `SUPABASE_URL` is wrong, or the project is paused (restore it in Supabase). |
   | `NOT CONFIGURED`  | The two repository variables aren't set.                                   |
6. **Check it.** Open the site, log in as the admin, go to **Operations → Settings**. The **Database** panel
   should say **Connected**. The first visitor creates and seeds the shared workspace automatically.

How it works: the whole workspace is one JSON row (`viewproof_state`). Every change is saved with the
revision it was based on (`vp_save`); if another visitor saved first, the app takes their newer copy and
re-applies its change on top, so balances and limits are always checked against the latest data. Browsers
pick up other visitors' changes every 5 seconds. Only admins see **Reset database** in the top banner.

> **Security: this is still a demo, not a bank.** The rules run in the browser and the anon key ships in the
> page, so a technically skilled visitor can read the whole workspace (including password hashes and emails)
> and write arbitrary data through `vp_save`. Change the demo passwords before sharing the link, don't store
> real personal data, and don't move real USDT. For production, move the engine's rules into a server
> (Supabase Edge Functions or the original Express API) with per-user Row Level Security.

## Demo accounts

| Role       | Email                  | Password            |
|------------|------------------------|---------------------|
| Admin      | admin@viewproof.demo   | Admin#ViewProof1    |
| Advertiser | brand@viewproof.demo   | Brand#ViewProof1    |
| Viewer     | alice@viewproof.demo   | Viewer#ViewProof1   |
| Viewer     | bob@viewproof.demo / carol@viewproof.demo | Viewer#ViewProof1 |

Bob was invited by Alice and Carol by Bob, so referral earnings are visible straight away.
Use **Operations → Demo clock** to jump 48 hours and watch pending rewards clear. **Reset demo** in the
top banner wipes the workspace.

## Important: what GitHub Pages can and can't do

GitHub Pages only serves static files. There is no server, so in this build the whole platform engine
(`lib/engine/`) runs **in each visitor's browser** and stores data in `localStorage` (or, with the optional
database above, in one shared Supabase row). That makes it a
complete, clickable product demo and prototype — but it is **not** safe for real money: anyone can edit
their own browser storage. Before handling real USDT you need a server-side backend (the original
Express/MongoDB API, Supabase, etc.) holding the ledger, with the engine's rules moved there. The UI only
talks to the engine through `usePlatform()`, so swapping in an HTTP client is a contained change.

## Features

**Viewers:** verified ad player (timer counts only visible seconds), daily streaks with milestone bonuses
paid from platform revenue, earnings chart, wallet with searchable/exportable rewards and personal ledger,
withdrawals with KYC, 2-level referrals with invite QR code and share buttons, weekly leaderboard, plans.

**Advertisers:** USDT deposits with QR, campaign creation with live preview, per-campaign analytics
(views per day, verification rate, views left), budget top-ups, creative edits (re-reviewed), CSV export.

**Admins:** KPI dashboard with activity and revenue charts, solvency and one-click ledger verification,
deposit / withdrawal / identity / campaign / fraud queues with **bulk approve**, user search with bulk
suspend, ledger explorer, CSV export everywhere, broadcast notifications, a site-wide announcement banner,
editable revenue split, rules and streak bonuses, demo clock.

**Everyone:** forgot / reset password, show-password toggle and strength meter, profile picture,
"sign out other devices", light / dark / system theme, notifications page with filters, download my data,
installable PWA with offline app shell, mobile layout, skip link and screen-reader chart tables,
per-page titles, Open Graph image, sitemap and robots.txt.

## Project layout

```
app/                 Pages (App Router, all statically exported)
  page.tsx           Landing with the interactive view receipt
  how-it-works/      Revenue model FAQ
  login/ register/   Auth with email OTP (code shown on screen in the demo)
  watch/             Ad player — timer runs only while the tab is visible
  wallet/            Balances, withdrawals, rewards, personal ledger
  referrals/ plans/ account/   Invite tree, plan calculator, KYC & profile
  advertiser/        Campaigns, live preview, USDT deposit with QR
  admin/             Solvency, queues, fraud, users, ledger explorer, settings
components/          Shell, providers (engine context, toasts), UI kit, data table & charts, theme
lib/engine/          Platform engine: types, seed data, ledger, rules
lib/engine/remote.ts Optional shared database (Supabase REST, optimistic concurrency)
supabase/schema.sql  Table + functions to run once in the Supabase SQL editor
tests/               Engine, feature and shared-database tests (19)
```

## What changed from AdsWatch

- **Framework:** Vite + React Router + Redux → Next.js 16 App Router, TypeScript, Tailwind CSS 4, static export.
- **Hosting:** Docker/Mongo/Redis/Nginx → a single GitHub Actions workflow to Pages.
- **Money:** floats → integer micro-USDT; single-entry wallet fields → balanced double-entry postings with a hash chain, reconciliation, and a solvency check derived from the ledger.
- **Ad player bug fixed:** the original opened the advertiser site in a new tab and then required the original tab to stay focused, which is impossible. Ads now play in-page (headline creative or YouTube embed) and the timer counts only visible seconds.
- **Fraud review now has teeth:** confirming a flag voids pending rewards and returns them to the advertiser; high-risk open flags hold releases.
- **KYC privacy:** document numbers are never stored — only the last 4 characters and a SHA-256 fingerprint for duplicate detection.
- **Plans honesty:** the Plans page computes what extra slots would earn at today's campaign volume next to the price.
- **Admin:** deposit/withdrawal/KYC/campaign queues with reasons, fraud queue, user suspension, editable settings, ledger explorer, audit log, data export.

## Not carried over (needs a real backend)

Email delivery, TOTP 2FA, file uploads for KYC, refresh-token cookies, server rate limiting, on-chain
verification. These belong server-side.
