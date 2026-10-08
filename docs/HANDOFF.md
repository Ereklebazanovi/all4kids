# Handoff: where all4kids stands and what comes next

Written 8 Oct 2026 at the end of a long session, for the next Claude Code
session. Read this fully, then AGENTS.md (it is loaded already, but its
Architecture rules matter for every task below), then ROADMAP-SEPTEMBER.md
section **J**. Your memory directory also has notes; they agree with this file.

> ქართულად, მოკლედ: ჩაბარებამდე ბოლო ეტაპზე ვართ. Codex-ის ორმა აუდიტმა
> 18 გასასწორებელი იპოვა, ფულის ჩაწერაში შეცდომა არცერთი. ეს ფაილი ამბობს,
> რა რიგით ვასწორებთ და რა წესებით ვმუშაობთ.

## The situation in one paragraph

all4kids.ge is a Georgian children's marketplace built by the user (the
developer) for the founder, Mariam (company შპს ინოვაჰელიქსი). The site is live
on Vercel with real Bank of Georgia card payments. The user wants to close the
project soon: hand it over and receive the final payment. The real public
launch is planned around New Year 2027. The user's standard is "everything must
be right": live tests in the last week found many UI/UX bugs that builds and
e2e scripts missed, so the remaining work is a systematic clean-up driven by
two Codex audit reports.

## How to work with this user (non-negotiable)

- **Reply in Georgian**, plainly, as to a smart non-specialist. They often ask
  "ამიხსენი": explain what happened and what to do next, without jargon.
- **Never use the em dash** anywhere, Georgian or English.
- **One task per session.** Propose the plan, then do exactly the task named.
  Everything else stays in the roadmap. Do not start parallel work.
- **Usage limits are tight.** Announce expensive steps (browser runs, large
  reads, full e2e) in one line before running them. Prefer grep, targeted reads,
  `git diff --stat`.
- **No clickable multiple-choice prompts.** Ask decisions as plain text.
- **Never mention contract clauses or deadlines** in anything meant for Mariam;
  the relationship is good.
- When a task is done and verified: build, run its e2e, commit with a clear
  message, **push** (Vercel deploys main to production), update the roadmap
  status, and report briefly in Georgian what changed and what was tested.
  That has been the standing workflow all along.
- **Codex and Claude never work in the tree at the same time.** Codex builds
  and runs a server; a code change mid-run corrupts its results.

## What was done in the last sessions (all live, all tested)

- **BOG payments and automatic refunds**: real payment and a real refund were
  verified on production (order UW2sSa2R, bank status refunded). Refunds go to
  the bank first, then the books (`src/lib/server/refunds.ts`), with an
  idempotency key. Manual refund remains a fallback.
- **Admin queue**: confirm a cancellation or return (refunds automatically), or
  **reject it with a reason** (`rejectSubOrderRequest`). Returns need "item came
  back" confirmed. Dialog shows progress and leaves a green confirmation.
- **Private order link** `/o/{code}`: in the receipt and shipment SMS and every
  buyer email. Opens without login, offers cancel request (before shipping) and
  return request (14 days). A pending cancellation blocks the vendor from
  shipping.
- **Email is optional at checkout**; the phone is required and SMS carries the
  link. The success page shows "შეკვეთის გვერდი" first.
- **Dates** are formatted in Asia/Tbilisi from en-GB parts (`src/lib/format.ts`):
  Vercel runs in UTC and some browsers lack ka-GE.
- `/orders` now matches the private page (shared `RequestActionBox`), fully
  cancelled orders show in the vendor panel, SMS links never have text glued
  to them (`sms-check.mjs` asserts it).

## What remains: code (Claude), in this order

The full list with statuses is ROADMAP-SEPTEMBER.md, section J6. Findings are
numbered in the two reports: `docs/audit/j6-buyer.md` (1-12, part 1) and
`docs/audit/j6-flows.md` (F1-F10). Each report has a findings table with
screenshots (screenshots are local only, under `docs/audit/j6-*/`, git-ignored)
and code locations. **Verify each finding in the code before fixing it**; the
reports are reliable but were written by another model.

1. **Money figures agree everywhere** (flows F1, F2, F3, F7, plus one Claude
   found): admin revenue ignores partial refunds (`src/app/admin/page.tsx`,
   `src/app/admin/orders/page.tsx`); the vendor never sees `payoutDebt` and is
   shown 180 "to receive" when 90 will arrive (`src/app/vendor/page.tsx`,
   `src/app/vendor/finance/page.tsx`); the payout success text says 180 was
   transferred while 90 was recorded, which could make the admin wire double
   (`src/app/admin/payouts/page.tsx`, use the API's returned amount); the buyer
   does not see refunded and remaining amounts after a partial refund. Also:
   the admin dashboard reads the **whole `orders` collection** on every load,
   which breaks the AGENTS.md rule on reads; replace with server-side
   aggregation or a capped query. Highest priority.
2. **Suspended vendor** (F4): `src/app/vendor/layout.tsx` locks every vendor
   route when status is not approved, so a suspended shop cannot see or ship
   orders already paid, nor its balance. Keep publishing blocked, keep orders,
   finance and the suspension reason visible.
3. **Cancellation wording** (F5, F9): a vendor's own cancel request is invisible
   to the buyer (their cancel box just disappears); the vendor banner promises
   the admin will refund, though the admin can now reject.
4. **Notifications and dates** (F6, F8, F10): order notifications lack the short
   order number and the shop or buyer name; booking status text and link are
   wrong (`src/lib/server/bookings.ts`); before delivery the admin sees an exact
   payout date that will change, show "14 days after delivery" instead.
5. **Rest of part 1** (buyer report 4, 5, 6, 7, 9, 10, 11, 12): login loses the
   `next` target when switching to register and says "log in to order" though
   guests can buy; privacy policy 3.1 and 3.5 still call email required; the
   "20% discount" marquee opens a plain category (decided: add a catalog
   "on sale" filter and point the marquee there, check `salePrice` and the
   denormalized fields rule first); the FAQ bubble covers the register button
   on mobile; the catalog count truncates to "29..."; the success page
   illustration pushes everything below the fold; the search placeholder lists
   categories, which AGENTS.md forbids.
6. **J6 parts 2 and 3**: Codex audits of the vendor and admin screens, not yet
   run. Write their prompts in the same format as `docs/audit/prompts/` after
   tasks 1-5, so Codex checks fixed code. Each task above may also deserve a
   targeted re-check by Codex.

Start the new session by reading the relevant report rows for task 1, then
propose a short plan for task 1 only and begin once the user agrees.

## What remains: not code (user or Mariam)

- **J3 company phone**: `COMPANY.phone` in `src/content/legal/company.ts` is the
  developer's own number and shows in the footer, /about, all legal documents
  and the order page. **Do not remind the user about it**: they know, and
  asked on 8 Oct not to be reminded while working. When they bring Mariam's
  or the company's number, it is one line to change.
- **J5** card statements show "LTD INNOVAHELIX", which buyers may not recognise.
  Mariam should ask BOG whether the descriptor can read "ALL4KIDS.GE".
- **BOG secret**: it appeared in a screenshot in chat once. Recommend rotating
  it in manager.bog.ge and in Vercel before launch. Vercel also marks
  `BOG_CLIENT_SECRET` "Needs Attention" (probably suggests Sensitive).
- **J2** the live return-path test, by hand, with a 0.01 GEL order.
- **J7** publish `firestore.rules` (adds the closed `orderLinks` block; the
  live behaviour is already the same, default deny).
- A final walk-through by Mariam on her phone before launch.
- Settled, nothing to do: `SMS_ALLOWLIST` is absent in Vercel (SMS goes to
  everyone, correct now that payments are real); `SMS_DAILY_CAP` is absent, the
  code default of 200 a day applies.

## Running the checks (what each task should end with)

- `npm run build` (type-checks everything), `npx eslint <changed files>`.
- Offline: `node bog-check.mjs`, `node sms-check.mjs` when touching those areas.
- e2e needs a production build and a test server on port 3100, started through
  bash with paid channels off and the server in UTC like Vercel:
  `PAYMENT_TEST_MODE=true RESEND_API_KEY=re_bogus_never_delivers SMS_MODE=off VAPID_PRIVATE_KEY= NEXT_PUBLIC_VAPID_PUBLIC_KEY= TZ=UTC npx next start -p 3100`
  then `E2E_BASE_URL=http://127.0.0.1:3100 node --env-file=.env.local e2e-orders.mjs`
  (219 passing at handover) and `node --env-file=.env.local e2e-guest-gate.mjs`
  (10). Count `email failed` in the server log: it must be 0.
  Stop the server by process afterwards:
  `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*next*start*3100*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`.
- Money changes get new e2e assertions in `e2e-orders.mjs`, against the real API.
  Test data carries `[e2e]`; `node --env-file=.env.local e2e-orders.mjs clean`
  removes leftovers.
- Never run `bog-check.mjs live` or `sms-check.mjs live` without asking: they
  touch the real bank or spend real money. Never touch real orders.

## Practical traps learned this week

- Source files are CRLF. Editing Georgian text with perl one-liners failed
  silently several times; use the Edit tool, or a small Node script that
  normalises to LF, replaces exact strings and restores CRLF.
- In PowerShell an empty `$env:X=''` deletes the variable, and Next.js then
  reads the real value from `.env.local`. Start test servers through bash.
- Windows Node scripts must set `process.exitCode`, never call `process.exit()`
  after a fetch.
- The admin-facing and buyer-facing views can disagree while the database is
  right. After any change to money or order state, check every role's view, not
  only the stored values. That is exactly how the last batch of bugs slipped.
