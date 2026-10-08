Task J6 parts 2 and 3: vendor panel and admin panel audit. Report only, no code changes.

**Run this only after J6 tasks 4 and 5 are marked Done in ROADMAP-SEPTEMBER.md,
and in a chat that did not write that code.** The point is fresh eyes on fixed
code.

Read AGENTS.md first, then docs/HANDOFF.md (what changed on 8-9 Oct and why).
Same hard rules, setup, Chrome traps, test-data tagging and cleanup as in task
J6 part 1 (docs/audit/prompts/j6-1-buyer.md is that task, docs/audit/j6-buyer.md
describes how that run went; reuse its harness). That includes its shell note:
start the server through bash, never with empty PowerShell variables. Paid
channels stay off (`PAYMENT_TEST_MODE=true`, bogus `RESEND_API_KEY`,
`SMS_MODE=off`). Never touch real orders, never run `bog-check.mjs live` or
`sms-check.mjs live`. Write the report in Georgian, never use the em dash.

## Why

Part 1 walked the buyer's site and the flows report walked events across roles.
Nobody has yet walked every vendor and admin screen as the person who uses it
daily. The question for every screen is the one the live tests kept asking:
does the person understand what happened and what to do next?

## Accounts

Create `[e2e]`-tagged accounts: one approved vendor with products, a service,
orders in every state (new, confirmed, shipped, delivered, cancelled by buyer,
cancelled by the shop, returned, paid out, paid out then cancelled so a debt
exists), one **suspended** vendor with a paid order in progress, and one admin.
Use the real APIs to get there, as the e2e scripts do; move `payoutEligibleAt`
into the past only on your own test sub-orders when a payout must mature.

## Screens

Every page at 390 and 1280 pixels, in real Chrome, signed in as the right role,
and in every state it can be in: empty, loading, error, success, long content.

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

## Output

`docs/audit/j6-vendor.md` and `docs/audit/j6-admin.md`: one section per screen,
a small table per section (state, expected, actual, OK or problem), screenshots
under `docs/audit/j6-vendor/` and `docs/audit/j6-admin/` (git-ignored, local
only), then a combined findings table per report with severity P0 (money or an
order wrong or missing for someone, or an action that silently fails), P1
(confusing or inconsistent), P2 (polish), the code location, and a suggested fix.
Clean up every `[e2e]` record you created and say in the report that you did.
