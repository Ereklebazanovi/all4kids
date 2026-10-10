Task J6 business screens: signed-in buyer, vendor panel and admin panel audit.
Report only, no application code changes. Updated 10 Oct 2026.

**Run this only after J6 tasks 4 and 5 are marked Done in ROADMAP-SEPTEMBER.md,
and in a chat that did not write that code.** The point is fresh eyes on fixed
code.

Run three separate parts, in this order: signed-in buyer, vendor, admin. Finish
each report before starting the next part. Do not run any of them in the chat
that implemented J6 tasks 4 and 5 or their mobile follow-up fixes.

Read AGENTS.md first, then docs/HANDOFF.md (what changed on 8-9 Oct and why).
Same hard rules, setup, Chrome traps, test-data tagging and cleanup as in task
J6 part 1 (docs/audit/prompts/j6-1-buyer.md is that task, docs/audit/j6-buyer.md
describes how that run went; reuse its harness). That includes its shell note:
start the server through bash, never with empty PowerShell variables. Paid
channels stay off (`PAYMENT_TEST_MODE=true`, bogus `RESEND_API_KEY`,
`SMS_MODE=off`). Never touch real orders, never run `bog-check.mjs live` or
`sms-check.mjs live`. Write the report in Georgian, never use the em dash.

## Isolation before actions

A local Next server still uses the configured Firestore database. Localhost
alone does not make admin settings safe to save. Verify both client and server
Firebase project IDs before creating fixtures. Use only owned `[e2e]` records
for orders, users, vendors, listings, bookings and payouts. Never modify a real
order, real account, existing category or production-wide setting.

Saving shared settings (copy, FAQ, search, platform fees), changing real admin
membership, or publishing shared content requires a separate test Firebase
project or emulators with both client and server connected to it. Prepare and
verify that isolation first. If it is unavailable, inspect these screens without
saving, mark the write flows untested, and identify isolation as a prerequisite.
Never temporarily change a live value and rely on restoring it afterwards.

## Why

Part 1 walked the buyer's site and the flows report walked events across roles.
Nobody has yet walked every vendor and admin screen as the person who uses it
daily. The question for every screen is the one the live tests kept asking:
does the person understand what happened and what to do next?

## Accounts

Create `[e2e]`-tagged accounts: one approved vendor with products, a service,
orders in every state (new, confirmed, shipped, delivered, cancelled by buyer,
cancelled by the shop, returned, paid out, paid out then cancelled so a debt
exists), one **suspended** vendor with a paid order in progress, two buyers
with separate orders and bookings, and one admin (`role: "superadmin"`, the
actual admin role in `src/types/user.ts`). Include pending and rejected vendor
applications where their UI differs. Do not invent an extra `admin` role.
Use the real APIs to get there, as the e2e scripts do; move `payoutEligibleAt`
into the past only on your own test sub-orders when a payout must mature.

## Screens

Every page at 390 and 1280 pixels, in real Chrome, signed in as the right role,
and in every state it can be in: empty, loading, error, success, long content.
Check cramped header and action layouts at 360 and 640 pixels as well.

Signed-in buyer (first part): `/orders`, both orders and bookings, links to the
specific booking, cancellation and return actions, `/o/{code}`, notification
bell and unread count, `/community/mine`, checkout and the payment result while
already signed in, logout and login as the second buyer. Derive any additional
account screens from the actual route tree; there is no dedicated `/account`
page today. One buyer must never see the other's private data, including after
logout, account switching, browser back navigation and direct URL requests.
Compare guest and signed-in behavior without assuming a guest has a user doc.
Account-owned lists require the correct uid. `/o/{code}` intentionally follows
a different contract: anyone holding the random private code can view the
redacted order and file a request. Forwarded-link access is accepted design,
not an authorization bug. Verify that this page exposes no address, phone or
email, that the code is not the order ID, and that `orderLinks` is closed to
client reads. The known cross-browser guest booking gap remains the separate
low-priority roadmap decision; do not expand this audit into implementing it.

Vendor (part 2): /vendor, /vendor/products, /vendor/products/new,
/vendor/products/[id], /vendor/services, /vendor/services/new,
/vendor/services/[id], /vendor/orders (every tab, every action and its dialog,
including requesting a cancellation and withdrawing it), /vendor/bookings,
/vendor/reviews, /vendor/finance, /vendor/profile. Then the same panel as the
**suspended** vendor: what is open, what is hidden, whether the banner explains
the reason and the next step, and whether a paid order can still be shipped.

Admin (part 3): /admin, /admin/vendors (approve, reject, suspend with a reason,
restore), /admin/products and /admin/services (moderation both ways),
/admin/orders (list, filters, detail, the cancellation and return queue: confirm,
reject a buyer's request, confirm "item came back"; a shop's own cancellation
must offer no reject button and must show the shop's cancellation count),
/admin/payouts (preview, debt, record a payout, the success text), /admin/reviews,
/admin/categories, /admin/community, /admin/blog (list, new, edit, preview),
/admin/faq, /admin/copy, /admin/search, /admin/settings, /admin/admins.

## For every screen, check

- money figures agree with the other screens and with Firestore (the vendor's
  "next payout" must equal the admin payout list for that shop; revenue must be
  paid minus refunded);
- counters, tiles and badges match the lists they summarize;
- every action gives visible feedback: progress while it runs, a clear result,
  an error that says what went wrong and what to do;
- wording names things the way a vendor or an admin recognizes them, never
  internal field names, and does not promise an outcome someone else decides;
- notifications produced by the actions you perform exist for the right person,
  name the order and the shop or buyer, and link to the right page;
- nothing scrolls sideways at 390, nothing important is hidden below a fixed
  element, buttons are reachable with a thumb;
- AGENTS.md rules: no hardcoded category lists in copy, no em dash, colours from
  tokens only.

## Business flows and permissions

Trace the same owned order through all three roles: two shops in one cart,
payment pending/success/failure, stock reservation and release, confirmation,
shipment, delivery, buyer cancellation/return, request rejection, refund,
payout eligibility and payout with a debt. Verify item sums, delivery charges,
commission, shop earnings, refunded amounts and payout figures against the
stored records, not just against matching text on two screens. Check that
booking status, payout dates and notification links tell the same story.

For every sensitive action, test direct API access as signed-out, anonymous,
customer, another vendor, suspended vendor and superadmin where applicable.
A hidden button is not evidence of authorization. Check retries, double clicks
and concurrent requests on owned data: stock, refund and payout must not move
twice. Test stale forms and a denied action with clear visible feedback.

Observe Firestore requests on representative screens: pagination, counts,
repeated subscriptions, navigation and account switching. Do not scan the live
product collection merely to estimate cost. Record measured behavior and cache
limits, distinguishing emulator observations from production billing.

This audit uses mock bank results and disables paid/outbound channels. It does
not prove real bank settlement or physical-device delivery. List those gaps
explicitly for a separately agreed controlled launch check.

## Output

`docs/audit/j6-account.md`, `docs/audit/j6-vendor.md` and
`docs/audit/j6-admin.md`: one section per screen,
a small table per section (state, expected, actual, OK or problem), screenshots
under `docs/audit/j6-account/`, `docs/audit/j6-vendor/` and `docs/audit/j6-admin/` (git-ignored, local
only), then a combined findings table per report with severity P0 (money or an
order wrong or missing for someone, private data or privileged actions exposed
to the wrong role, or an action that silently fails), P1
(confusing or inconsistent), P2 (polish), the code location, and a suggested fix.
Clean up every `[e2e]` record you created and say in the report that you did.
For every finding include reproducible steps, expected and actual results,
the account role, screenshot and verified code location. End each report with
tested and untested flows, cleanup evidence and the next proposed fix. The
audit is not passed while a critical money, stock or access issue remains;
untested shared-setting writes are an explicit gap, never an implicit pass.
