# Handoff: fixing the J6 audit findings

Written 12 Oct 2026 by the Claude Code session that ran J6 tasks 1-3, reviewed
Codex's tasks 4-5, and fixed V1/V2. For the **next Claude Code session**.
Read this file, then `docs/HANDOFF.md` (working rules, checks, traps; long, so
read its "How to work with this user", "Running the checks" and "Practical
traps" parts), then AGENTS.md is loaded automatically.

> ქართულად: სამი აუდიტი (მყიდველი, ვენდორი, ადმინი) დასრულდა და 36
> ხარვეზი იპოვა. ფული და უფლებები ძირითადად რიგზეა. ყველაზე საშიში (V1,
> მაღაზიების საბანკო მონაცემები საჯარო იყო) უკვე გასწორდა. ახლა Claude
> ასწორებს ფულს, მონაცემებსა და უფლებებს, ორ პარტიად, მერე Codex ეკრანებს.

## The user, in five lines

- Reply in **Georgian**, plainly and **compactly**. Never the em dash.
- **Goal: close the project, hand it to the founder (Mariam), get the final
  payment, soon.** The public launch date is her business; never argue "no
  hurry, launch is far away".
- The user guards the Claude usage limit: announce expensive steps, prefer
  grep and targeted reads, do not re-read what this file already tells you.
- Plan, wait for agreement, then do it. The user often approves a whole batch.
  End every batch with a short report: what changed, what was tested, **how
  the user can check it live in 2 minutes**, what is next. Do not remind them
  about `COMPANY.phone`.
- Deploy only by `git push` (Vercel builds `main`), then confirm production
  updated. Never deploy from the local folder with the Vercel CLI.

## Where things stand

- J6 tasks 1-5 are done and live (money figures, suspended vendor, shop
  cancellations, notifications and dates, buyer report part 1 items). Codex's
  work was reviewed on 10 Oct: no money or permission regressions.
- J6 task 6, the business audit, is done in three reports, all committed:
  `docs/audit/j6-account.md` (A1-A8), `docs/audit/j6-vendor.md` (V1-V13),
  `docs/audit/j6-admin.md` (AD1-AD15). Each has a findings table with code
  locations and reproduction steps. Screenshots are local, git-ignored.
- **V1 and V2 are fixed and live** (`3dbaa2a`, rules deployed 12 Oct, which
  also closed J7): `vendors/{id}` is readable only by its owner and admins,
  the owner may update only the profile-page fields
  (`affectedKeys().hasOnly`), and buyers get public shop fields from
  `/api/vendors/public` (`src/lib/server/vendors.ts` `getPublicVendors`,
  client `src/services/public-vendors.ts`). e2e-listings scenario 11 proves it
  against the live rules.
- Checks at handover: `e2e-listings` 118, `e2e-orders` 283,
  `e2e-guest-gate` 10, `e2e-mobile-layout` 239, all passing.

## The fix plan (agreed in principle with the user)

Duplicates were merged: the stale-data-after-account-switch bug appears as
A1, V6 and AD3; the "load error shown as empty" bug as A2, V4, AD6, AD8.
**Verify every item in the code before fixing**; the reports are good but
were written by another model.

### Claude, batch 1 (critical) `[Done 13 Oct, bb1ea7d, rules deployed]`

1. **AD1, introduced by Claude's own withdraw feature.** A shop withdraws its
   cancellation request (`withdrawCancelBySeller`), but an admin whose queue
   dialog was opened earlier presses confirm and `cancelWithRefund`
   (`src/lib/server/refunds.ts`) still refunds and cancels: neither it nor
   `cancelSubOrder` checks that a request is still pending. Fix in three
   places so no path can refund without a live request: the pre-bank check in
   `cancelWithRefund` (require `cancelRequested || returnRequested`), the
   transaction in `markRefundStarted` (re-check before the bank call; the
   withdraw already refuses once `refundStartedAt` is set, which closes the
   race), and a `requireRequest` option checked inside the `cancelSubOrder`
   transaction for the test and manual paths. Check whether anything else
   calls `cancelWithRefund` without a request before making it mandatory.
   e2e: shop requests, shop withdraws, admin confirms, expect 409, no refund
   record, sub not cancelled, stock untouched.
2. **AD2.** Approving a product or service of a **suspended** vendor publishes
   it (`moderateProduct` in `src/lib/server/products.ts`, the service twin in
   `src/lib/server/services.ts`), and a booking can still be created for a
   suspended shop (`src/lib/server/bookings.ts`, create path). Suggested:
   approval of a suspended vendor's item writes status `suspended` (restore
   already moves `suspended` to `approved`) and tells the admin it appears on
   restore; booking creation refuses unless the service is `approved` and the
   vendor is `approved`.
3. **V3.** The vendor's quick stock +/- writes an absolute number computed
   from a stale screen, and the rules accept `NaN`
   (`src/app/vendor/products/page.tsx`, `src/services/products.ts`,
   `firestore.rules` products update). Checkout does not reject non-finite
   stock (`src/lib/server/orders.ts`, stock check). Suggested: move the quick
   stock edit to a server route that applies a delta in a transaction and
   recomputes `inStock`, close client stock writes in the rules, and treat
   non-finite stock as 0 at checkout. Rules change means: deploy code first,
   then rules (see V1 for the order).
4. **V5.** Clearing both bank fields on `/vendor/profile` says "saved" but the
   old IBAN stays, because the patch omits `payout` when empty. Decide in the
   plan: delete `payout` (payouts then refuse until filled) or refuse with a
   clear message. Success text only after the real write.

### Claude, batch 2 `[Done 13 Oct, 26bd3b9]`

5. **A1 / V6 / AD3**: after switching accounts in the same browser the
   previous person's data stays on screen: the notification bell list, the
   checkout form (address, phone), the payment result page,
   `/community/mine`. Bind these states to the uid (reset on uid change,
   ignore late responses for an old uid); keying the components by uid is the
   simplest route. `src/components/NotificationBell.tsx`,
   `src/app/checkout/page.tsx`, `src/app/checkout/success/[id]/page.tsx`,
   `src/app/community/mine/page.tsx`, `src/context/AuthContext.tsx`.
6. **A5**: two concurrent reviews by one author count twice: the duplicate
   query in `src/lib/server/reviews.ts` runs outside the transaction and the
   review id is random. Use a deterministic id `${uid}_${targetId}` checked
   with `tx.get` and written with `tx.create` inside the transaction; keep the
   old query for legacy random-id reviews.
7. **V9**: a completed or cancelled booking can be moved back, and concurrent
   changes notify twice (`setBookingStatus` in `src/lib/server/bookings.ts`).
   Allowed transitions inside the transaction, final states final, same
   status is a no-op without a notification.
8. **AD5**: the admin's delivery fee edit on `/admin/vendors` writes the legacy
   `deliveryFee`, while checkout uses the zone terms `delivery.tbilisi` /
   `delivery.regions` (`src/lib/delivery.ts`), so the admin's 6 GEL is ignored
   and 5 is charged. Edit the zone terms instead, refresh the card, notify the
   vendor.
9. **AD12**: opening the bell marks everything read and zeroes the counter
   although only 20 were shown (`src/services/notifications.ts`). Count only
   what was actually marked.
10. **AD13**: confirming a cancellation of an already paid-out order says the
    balance decreases, but a debt is created. The queue row needs `paidOut`;
    the text must say "debt".

### Codex work chat, after Claude's batches

**Implemented 13 Oct 2026, all 22 IDs below.** Build, lint and 885 e2e
assertions passed. The new browser regression is `e2e-j6-fixes.mjs`; full
details and limits are in `docs/audit/j6-fixes.md`. Also closed the remaining
A1 gaps in `/orders` and `AuthContext`. The two required indexes are live and
verified. Code is committed locally as `eb1a569` on
`codex/j6-fixes-2026-10-13`. Automatic approval review rejected committing
and pushing directly to main because production publication needs explicit
current user approval. Approval has been requested. Main, production and
the category-delete rules are not updated yet. After approval: merge/push,
verify production, then deploy the rules.

Screen states and copy, give the IDs and let it read the reports:
A2/V4/AD6/AD8 (error vs empty, with retry, one pattern everywhere), A3
(`/orders` beyond 20, cursor pagination), V13 (vendor payout history paged,
totals on the server), A4, A6, A7, AD4, AD7, AD11, AD14, V11 (dialogs, refresh
after actions, visible errors), V10 and AD10 (mobile layout), V12 (Georgian
upload widget), A8 (bell badge colour), V7 and V8 (price-only edit wipes the
safety warning; rejected listing has no resubmit path), AD9 (full moderation
view), AD15 (category usage check reads all products).

**Never run two agents' e2e at the same time**: every e2e sweep deletes all
`[e2e]` records, including the other agent's fixtures, and both share the
working tree. One agent at a time.

## Still open, not code

- Tell Mariam the privacy policy was adjusted to reality (v1.4, email
  optional); it is her lawyer's text.
- Offered, not started: a one-page handover checklist comparing the contract
  annex (`docs/teqnikuri-shetavazeba.md`) with the live site, to show which
  findings block acceptance. Useful for closing the project; propose it after
  batch 2.
- Guest booking private link: low priority, decide before handover whether it
  is needed at all.
- Live order `dX27nASOIUa0kmUbcy7p` (242 GEL, paid, one part cancelled without a
  refund record) inflates admin revenue; the user decides.
- J2 live return test, J5 statement descriptor, rotate the BOG secret.

## Practical notes from this session

- Edit Georgian text with a Node patch script written to a file by the file
  tool (normalise CRLF to LF, exact replace that fails on 0 or 2+ matches,
  restore CRLF). Bash heredocs mangled Georgian and `"\n"`. `fs.writeFileSync`
  needs the folder to exist.
- Rules deploy: `npx firebase deploy --only firestore:rules --project all4kids-7dee8 --non-interactive`.
  Index deploy is the same with `firestore:indexes`; never `--force`.
- `e2e-mobile-layout.mjs` leaves `.tmp-j6-mobile-*.png` in the repo root;
  delete them after a run.
- Production check after a push: poll a new route or changed text on
  `https://www.all4kids.ge` until it answers, before deploying rules that
  depend on the new code.
