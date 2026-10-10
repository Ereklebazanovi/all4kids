# Handoff: where all4kids stands and what comes next

Rewritten 9 Oct 2026 at the end of the Claude Code session that closed J6
tasks 1-3. **Development now continues in Codex**, because the user's Claude
usage limit ran out for the week. Read this file fully, then AGENTS.md (Codex
loads it automatically; its Architecture rules matter for every task below),
then ROADMAP-SEPTEMBER.md section **J**.

Updated 9 Oct in Codex: task 4 is complete and pushed (`6816b5e`). Task 5's
first part (`4355215`), sale filter and mobile layout fixes are complete.
Sale filter code `67fc115` was deployed manually with the user's explicit approval
on 9 Oct. Production is READY and the public page was verified against Firestore.
Task 5 part 3 code `94f646c` is tested, committed and pushed. Its manual production
deploy is complete on 10 Oct after the user's explicit authorization. Deployment
`dpl_7ijuir7PZDn1XGjAR7GCud74nrbP` is READY and aliased to `www.all4kids.ge`.
Production build and TypeScript passed. Public register and catalog HTML confirmed
the new help placement and full counts; do not redo implementation or deployment.

> ქართულად, მოკლედ: ჩაბარებამდე ბოლო ეტაპზე ვართ. Codex-ის ორმა აუდიტმა
> 18 გასასწორებელი იპოვა. ფულის ციფრები, შეჩერებული ვენდორი და გაუქმების
> გზა უკვე გასწორდა და ცოცხალზეა. შეტყობინებები, თარიღები, შესვლა და ტექსტები
> გასწორდა, ფასდაკლების ფილტრი დაემატა და მობილურის სამი ხარვეზიც გასწორდა. რჩება
> ვენდორისა და ადმინის ეკრანების
> აუდიტი ცალკე ჩატში. ეს ფაილი ამბობს, რა რიგით და რა წესებით.

Latest application code on 10 Oct is `3b82a6a`: compact FAQ and background
scroll locking. It is committed, pushed and live. Production deployment
`dpl_9WCHXuBAJkBH3XkoKfghfQUWxruE` is READY at `www.all4kids.ge`, build and
TypeScript passed. Public Chrome verified the 390x500 popup and touch scrolling;
details below. Do not redo the completed buyer fixes. Task 6 belongs in a new chat.

## The situation in one paragraph

all4kids.ge is a Georgian children's marketplace built by the user (the
developer) for the founder, Mariam (company შპს ინოვაჰელიქსი). The site is live
on Vercel with real Bank of Georgia card payments and automatic refunds. The
user wants to close the project soon: hand it over and receive the final
payment. The real public launch is planned around New Year 2027. The user's
standard is "everything must be right": live tests found UI/UX bugs that builds
and e2e scripts missed, so the remaining work is a systematic clean-up driven by
two Codex audit reports, `docs/audit/j6-buyer.md` (findings 1-12) and
`docs/audit/j6-flows.md` (F1-F10).

## How to work with this user (non-negotiable)

- **Reply in Georgian**, plainly, as to a smart non-specialist. They often ask
  "ამიხსენი": explain what happened and what to do next, without jargon.
- **Never use the em dash** anywhere: code, comments, UI copy, commits, replies.
- **One task at a time.** Verify the findings in the code, announce a short plan
  in Georgian and do exactly the agreed task. On 10 Oct the user explicitly
  authorized routine implementation, commit, push and production publication
  without asking for agreement at every step. Prepare the result on the live
  site before asking the user to inspect it, and provide direct links. Ask only
  for a genuinely missing decision. Existing exclusions remain: no real order
  changes, no live marquee writes and no task 6 audit in this chat.
- When a decision is genuinely the user's, explain the options in plain words
  and recommend one. They usually answer "do what is correct and accepted
  practice, considering Georgian reality". Ask as plain text, never as a
  clickable multiple-choice prompt.
- **Usage limits are tight.** Announce expensive steps (full e2e, browser runs,
  large reads) in one line before running them. Prefer grep, targeted reads,
  `git diff --stat`.
- **Do not remind the user about `COMPANY.phone`.** It is the developer's own
  number (`src/content/legal/company.ts`); they know and will bring Mariam's.
- **Never mention contract clauses or deadlines** in anything meant for Mariam.
- Finishing a task = build, eslint on changed files, the relevant e2e, update the
  roadmap status with a dated note, commit with a clear message, **push**, then
  report in plain Georgian **here in chat**. Verify publication separately:
  `Everything up-to-date` proves GitHub is current, not that production updated.
  The part 2 push did not start an automatic Vercel deployment. The user explicitly
  approved manual publication of that version; do not ask again for that action.
  The user does not read the roadmap, it remains the project journal. The report
  must have five points: what each problem was and what changed; what the buyer,
  vendor and admin will see, with exact message examples; what was tested and
  what could not be tested, with reasons; risks or decisions; the next step.
  On 10 Oct the user asked for more compact work and reports. Keep those points
  concise, prioritize what changed and where to inspect it live. Do not repeat
  completed implementation or passed tests without a new reason to do so.
  Every report must also explain what the user should do next: exact live links,
  a short sequence of clicks or actions, and the expected visible result. Name
  the next task and its short plan. A deployment notice and links alone are not
  enough; the user explicitly repeated this requirement on 10 Oct.
  Task 5 was approved as three separate parts, each ending with its own checks,
  commit, push and five-point report before the next part.
  The live marquee text and link are managed in `/admin/copy` and stored in
  Firestore. **Never change those live values yourself.** Build the sale filter,
  then give the user the exact link, suggested text and insertion steps.
- Never run `node bog-check.mjs live` or `node sms-check.mjs live` without
  asking: they touch the real bank or spend real money. Never touch real orders.

## Done in the last sessions (all live, all tested)

Earlier: BOG payments and automatic refunds (bank first, books second,
idempotency key), admin queue with confirm or reject-with-reason, private order
link `/o/{code}` in SMS and email, optional email at checkout, Tbilisi dates
(`src/lib/format.ts`), `/orders` matching the private page. Then, 8-9 Oct:

1. **Money figures agree everywhere** (F1, F2, F3, F7), commit `db12fd8`.
   - `orders.refundedAmount` is incremented on **every** paid cancellation,
     the last shop included (`cancelSubOrder`). `totalAmount` stays the
     original payment. Revenue is "paid minus refunded", computed once in
     `getOrderStats` (`src/services/admin.ts`) for both `/admin` and
     `/admin/orders`; the dashboard no longer reads the whole collection.
   - The vendor's "next payout" is computed on the server by the same
     `settleDebt` (`src/lib/server/payouts.ts`) that the admin payout list and
     `recordPayout` use, served by `/api/vendor/payout-summary`. The vendor
     sees next payout, pending (not yet matured) and debt separately. The rule
     behind it: **one formula, one function.** The bug was two formulas.
   - The payout success text uses the amount the API recorded.
   - Buyers see paid, refunded and final amounts on `/o` and `/orders`
     (`src/components/orders/OrderTotals.tsx`).
2. **Suspended vendor** (F4), commit `c5fea00`. Suspension stops new sales,
   not existing obligations: the panel stays open (orders, bookings, reviews,
   finance, profile), products and services pages say they are hidden until
   restore, a banner on every page gives the reason and what to do.
   `vendors.statusReason` is stored at suspension and cleared on restore.
   Publishing stays blocked on the server (`approvedVendor`).
3. **Shop cancellations** (F5, F9), commit `0d529c0`. **Decision changed:** the
   admin can no longer reject a shop's own cancellation request, since nobody
   can force a shop to ship an item it does not have; rejecting only delayed the
   buyer's refund. The shop withdraws its own request instead
   (`withdrawCancelBySeller`, `DELETE /api/vendor/orders/cancel-request`) until
   the bank refund has started. The buyer is notified at once ("the shop cannot
   send this part, the money comes back"), without the shop's reason, which is
   for the admin only, and again if the shop withdraws. `vendors.cancelCount`
   counts shop-initiated cancellations and the admin queue shows it (vendor
   rules 15.1: systematic cancellation is grounds for suspension). Rejecting a
   **buyer's** request still exists and is unchanged.

e2e at handover: `e2e-orders` 267/267, `e2e-listings` 87/87,
`e2e-guest-gate` 10/10.

## What remains: code, in this order

The full list with statuses is ROADMAP-SEPTEMBER.md, section J6.
**Verify each finding in the code before fixing it**; line numbers in the
reports have shifted since they were written.

4. **Notifications and dates, done** (F6, F8, F10), commit `6816b5e`.
   Order notices carry the short number and the shop or buyer; full and partial
   cancellations have different titles. Buyer `/o/{code}` links remain. SMS
   templates are unchanged. Booking notices link to the specific record in the
   current `/orders` session. A guest booking's private cross-browser link is
   a separate low-priority roadmap item after task 5, to decide before launch;
   no buyer email is stored, only the vendor receives SMS, and guests have no
   `users/{uid}` document. Payout timing is relative before delivery and uses
   the actual date after delivery. Task 5 part 1 also replaced the technical
   booking wording with the user's natural phrasing.
5. **Rest of buyer report part 1** (`docs/audit/j6-buyer.md` findings 4, 5,
   6, 7, 9, 10, 11, 12): login loses the `next` target when switching to
   register, and says "log in to order" though guests can buy; privacy policy
   3.1 and 3.5 still call email required (it is optional now); the "20%
   discount" marquee opens a plain category (decided: add a catalog "on sale"
   filter and point the marquee there; check `salePrice` and the denormalized
   fields rule in AGENTS.md first, it may need a stored boolean and an index);
   the FAQ bubble covers the register button on mobile; the catalog count
   truncates to "29..."; the success page illustration pushes everything below
   the fold; the search placeholder lists categories, which AGENTS.md forbids.
   **The split is approved, do not ask again:**
   - Part 1 is done: findings 4, 5, 6 and 11, plus the natural F8 wording.
     `next` stays in both forms and their links. The service guest action uses
     existing anonymous sign-in when needed, preserving an existing account.
     Privacy is version 1.4, updated 9 Oct. Tests: build, changed-file eslint,
     orders 283, services 55, listings 87, guest gate 10, auth flow Chrome 61,
     SMS offline 160, all passed. Test fixtures were deleted, email failures 0.
    - Part 2 is done: finding 7, `/products?sale=1`, native Firestore `onSale`
      filter, checkbox, chip and filter-preserving links. Server writes and
      approval use `product-sale.mjs`; approval re-reads prices in a transaction.
      Nine indexes were deployed without deleting old ones. All 81 sorted query
      combinations work by index merging. One-time
      `backfill-product-sales.mjs apply` wrote only the flag on 290 products
      (36 discounted, no invalid sale
      prices); no price, stock, status or timestamp changed. Default script mode
      is read-only. Cache keys include the flag. Build, eslint, orders 283,
      services 55, listings 101, guest gate 10, sale filter 144 and SMS offline
      160 all passed. The sale test covers queries/counts and Chrome at 390/1280,
      deletes its fixtures and proves settings/copy unchanged. The live marquee
      was not changed by the agent. The user inserted „ფასდაკლებული ნივთები“,
      badge „აქცია“, `/products?sale=1&stock=1` from admin/copy. On 9 Oct the
      user approved publication; the same application code was deployed to the
      existing project via
      `npx --yes vercel@latest deploy --prod --yes --scope erekle-bazanovis-projects`
      (CLI 63.1.0; installed CLI 44.7.3 was rejected as
      obsolete, no global installation changed). Deployment
      `dpl_ETKzXJaM1WKS2N89Dhqv6aU7vxjk` is READY, production build passed,
      `www.all4kids.ge` is aliased. Public HTML showed 33 discounted in-stock
      products, page 1 has 24 and page 2 has 9. Each rendered product matched the
      targeted Firestore query, each price was positive and below its regular
      price, each stock was positive, all 33 cards showed a crossed-out old price.
      The live home marquee href was read and confirmed, never written. A fresh
      read-only flag audit found 290 products, missing/stale flags 0. Only journal
      files changed after publication, application code remains `67fc115`.
      Server log: email failures 0, skipped test mail 74, no runtime errors.
      Never run marquee-check here: it writes live settings.
   - Part 3 is done on 9 Oct: findings 9, 10 and 12. Below 640px, help is an
     inline button before the footer; a mobile menu anchor reaches it on the
     current page and closes the menu. The desktop bubble stays fixed. The
     mobile catalog count gets its own row; controls wrap when necessary
     without hiding numbers. Payment result pages have less padding, a 96px
     mobile illustration, and put the order number, amount and paid private
     link before the guest account and push offers. Product details remain.
     Bank verification, cart clearing and SMS logic were not changed.
     Build and changed-file eslint passed. Orders 283, services 55, listings
     101, guest gate 10 and SMS offline 160 passed. New e2e-mobile-layout passed
     158 checks in real Chrome at 360/390/414/640/1280px; mobile height 700px.
     It covers help/menu/focus, register button hit targets, full counts and
     control separation, all three payment states and a real guest session's
     private order link. Screenshots at 390px were visually checked. The
     independent install offer is dismissed in the test, its behavior was not
     changed. Own fixtures and guest account were deleted, settings/copy stayed
     identical, email failures 0. No real payment, outbound delivery or physical
     phone test. Task 5 is done; the low-priority guest booking link decision
     stays after task 5, to decide before launch. Task 6 must use a separate chat.
     Production publication is verified separately from git push.
     Code commit `94f646c` is pushed. A previous automatic approval block was
     resolved on 10 Oct: the user authorized publishing
     this version and future agreed changes without renewed approval. The same
     application code was deployed, production build and TypeScript passed, and
     deployment `dpl_7ijuir7PZDn1XGjAR7GCud74nrbP` is READY at `www.all4kids.ge`.
     Public HTML confirmed the inline mobile help button on /register, full
     catalog counts, 24 cards on each first page, 290 total products and 33 sale
     products in stock. No app changes or repeated e2e runs were needed.
     The count placement adds no Firestore reads: native catalog requests use
     limit(24) plus count(), with a 300-second cache. Existing search, brand and
     price-range requests may read up to 400 matching documents, unchanged here.
     **10 Oct follow-up:** the founder rejected scrolling to footer help. Below
     640px its compact 40px launcher now lives beside search in the sticky
     header, always visible and clear of forms and prices. Desktop keeps a
     fixed 48px launcher. Opening help closes the mobile menu; the old anchor
     is removed. The dialog renders via a portal, below the mobile header.
     Header backdrop filtering is removed so the desktop launcher stays fixed
     to the viewport. CategoryTabs adds top padding: the outer 1px chip ring
     previously started above the horizontal scrollport and was clipped.
     No catalog queries, live marquee, SMS, payment or finance logic changed.
     Build, TypeScript, eslint, orders 283, services 55, listings 101, guest
     gate 10, Chrome layout 193 and SMS offline 160 passed. First browser
     navigation timed out before fixture creation; the complete rerun passed
     on unchanged code. Owned fixtures were removed, copy unchanged, email
     failures and runtime errors 0. Code `9950aba` is committed and pushed.
     Production deployment `dpl_CUNhmXSqrmVfkkB5Ro995oT5bebG` is READY at
     `www.all4kids.ge`; its build and TypeScript passed. A separate read-only
     Chrome check on production confirmed the 40px mobile header launcher,
     dialog opening/focus, complete category rings with 4px top/bottom space,
     and the 48px desktop launcher fixed 16px above the viewport bottom after
     scrolling. Public /register HTML also confirms placement and sizes.
     Later edits are journal/audit instructions only, app code is unchanged.
     **10 Oct FAQ follow-up:** the user asked for a smaller popup and no
     background scrolling. Mobile top/bottom anchoring stretched the popup;
     it now follows content height, capped at 420px and available viewport
     height, with 320px mobile and 360px desktop width. Header/close stay visible
     and long answers scroll inside with overscroll containment. A shared
     `page-scroll-lock` on html preserves body clip, sticky header, page position
     and scrollbar width; overlapping menu/help locks do not release each other.
     Closing or navigating restores scrolling, focus does not jump the page.
     Chrome also found transient 360px header overflow while Auth loaded:
     the account skeleton now follows the same 640px visibility as its actions.
     Build, TypeScript, changed-file eslint and Chrome layout 239/239 passed,
     at 360/390/414/640/1280px plus 390x500 with real touch events. Covers inner
     wheel/touch scrolling, background and edge containment, menu overlap,
     Escape/X, navigation, existing catalog/payment layouts. 390px popup viewed.
     Synthesized touch gestures did nothing in Windows Chrome; the test now
     dispatches actual touch events. Initial Auth cleanup timeout was recovered
     by deleting only the exact owned guest and profile; cleanup now retries and
     logs short errors. Final run removed owned fixtures, guest and profile,
     copy unchanged, server/browser errors 0. No new Firestore requests, bank,
     SMS, finance or live settings changes. Physical phone/Safari untested.
     Code `3b82a6a` is pushed and published: deployment
     `dpl_9WCHXuBAJkBH3XkoKfghfQUWxruE` is READY at `www.all4kids.ge`;
     production build and TypeScript passed. Public read-only Chrome at 390x500
     measured a 320x324px popup with close visible. Actual touch scrolled its
     body 105px while the page stayed at 840px; outside wheel stayed locked,
     X restored page scrolling. Screenshot viewed. Later edits are journal only.
6. **J6 business-screen audit: signed-in buyer, vendor and admin.** The prompt is
   ready: `docs/audit/prompts/j6-2-3-vendor-admin.md`. Run it **only after
   tasks 4 and 5 are done**, in a **separate Codex chat** that has not written
   the code, so it checks fixed code with fresh eyes. The 10 Oct plan adds a
   separate signed-in buyer pass, actual customer/vendor/superadmin roles,
   cross-role money/stock checks, direct API authorization, retries/concurrency
   and request cost observations. Shared-setting writes require verified
   isolated Firebase project/emulators; localhost still points at the configured
   database. Without isolation, inspect but never save those forms, and report
   the write flows untested. Do not run this audit in the implementation chat.

## What remains: not code (user or Mariam)

- **J3** company phone: waits for the number. Do not remind.
- **J5** card statements show "LTD INNOVAHELIX"; Mariam should ask BOG whether
  the descriptor can read "ALL4KIDS.GE".
- **BOG secret** appeared in a screenshot once: rotate it in manager.bog.ge and
  Vercel before launch.
- **J2** live return-path test by hand with a small real order.
- **J7** publish `firestore.rules` in the Firebase console.
- One live order, `dX27nASOIUa0kmUbcy7p` (242 GEL, buyer "ერეკლე მყიდველი"),
  is `paid` with one part cancelled and **no refund record**: probably an old
  test from before refunds were required. It inflates admin revenue by 242.
  Do not touch it; the user decides.
- A final walk-through by Mariam on her phone before launch.

## Running the checks

- `npm run build` (type-checks everything), `npx eslint <changed files>`.
- Offline: `node bog-check.mjs`, `node sms-check.mjs`, `node contrast-check.mjs`
  when touching those areas.
- e2e needs a production build and a test server on port 3100, **started
  through bash** with paid channels off and the server in UTC like Vercel:
  `PAYMENT_TEST_MODE=true RESEND_API_KEY=re_bogus_never_delivers SMS_MODE=off VAPID_PRIVATE_KEY= NEXT_PUBLIC_VAPID_PUBLIC_KEY= TZ=UTC npx next start -p 3100`
  then `E2E_BASE_URL=http://127.0.0.1:3100 node --env-file=.env.local e2e-orders.mjs`
   (283), `e2e-services.mjs` (55), `e2e-listings.mjs` (101) and
   `e2e-guest-gate.mjs` (10) the same way.
  `e2e-auth-flow.mjs` runs against that already-started server and creates its own
  headless Chrome and disposable accounts. It covers the login/register links,
  real registration and login with the return target, guest links and privacy
  copy on 390 and 1280 pixel screens.
   `e2e-sale-filter.mjs` covers native sale query combinations/counts and catalog
   navigation at those two sizes. Run fixture-based scripts sequentially: older
   scripts sweep all [e2e] fixtures and would delete another running test's data.
   `e2e-mobile-layout.mjs` checks the three mobile fixes at five widths, with
   its own Chrome, guest session and disposable payment-state fixtures. It uses
   no bank API and deletes every owned document and the guest Auth account.
  Count `email failed` in the server log: it must be 0.
  Stop the server by process afterwards (PowerShell):
  `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*next*start*3100*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`.
- New behaviour gets new assertions in the e2e scripts, against the real API.
  Test data carries `[e2e]`; `node --env-file=.env.local e2e-orders.mjs clean`
  removes leftovers.
- The e2e scripts run against the **live** Firestore project. That is how they
  have always worked; they create and delete only `[e2e]`-tagged data.

## Practical traps learned

- **Editing files with Georgian text:** sources are CRLF in the working tree
  (LF in git). Shell one-liners and bash heredocs have mangled Georgian text
  and turned `"\n"` inside strings into real line breaks. What works: write a
  small Node patch script to a file with a proper file-writing tool, which
  normalises to LF, replaces exact strings (fail if a string matches 0 or 2+
  times), restores CRLF, then run it with `node`. Then `node --check` scripts
  and `npx tsc --noEmit -p .`.
- **Firestore `sum()` needs a composite index that includes the summed field**,
  and a document missing an indexed field is not in that index. So never sum a
  field that some documents lack together with one that all have in a single
  aggregation: the missing ones silently drop out of both sums.
  `getOrderStats` runs two aggregations for exactly this reason.
- **Deploying indexes:** add to `firestore.indexes.json`, then
  `npx firebase deploy --only firestore:indexes --project all4kids-7dee8 --non-interactive`
  (the CLI is logged in as the owner account). **Never add `--force`**: the
  live project has indexes not in the file (one unknown, one unused
  `orders(paymentStatus, refundedAmount, totalAmount)`) and `--force` deletes
  them. A missing index throws `FAILED_PRECONDITION` with a link; test a new
  aggregation with a small read-only Node script before relying on it.
- In PowerShell an empty `$env:X=''` deletes the variable and Next.js then
  reads the real value from `.env.local`. Start test servers through bash.
- Windows Node scripts must set `process.exitCode`, never call `process.exit()`
  after a fetch.
- **Check every role's view after any change to money or order state**, not
  only the stored values. The admin, vendor and buyer views disagreeing while
  the database was right is exactly how the last batch of bugs slipped.
