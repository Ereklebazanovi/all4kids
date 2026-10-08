Task J6-flows: cross-role consistency audit. Report only, no code changes.

Read AGENTS.md first. Same hard rules, setup, Chrome traps, test-data tagging
and cleanup as in task J6 part 1 (docs/audit/prompts/j6-1-buyer.md is that task,
docs/audit/j6-buyer.md describes how that run went; reuse its harness). That
includes its shell note: start the server through bash, never with empty
PowerShell variables. Write the report in Georgian, never use the em dash.

## Why

The worst bugs found in live testing did not look broken on any single screen.
Example: an admin settled a cancellation, and the order silently vanished from the
vendor's panel, because the vendor list read only paymentStatus "paid" and the
settled order had become "refunded". Every page rendered fine. Only checking the
OTHER role's view after an action reveals this class of bug.

## Method

For each event below, perform it through the real API or UI as the acting role,
then open the views of all three roles (buyer via /o/{code} and /orders, vendor via
/vendor, /vendor/orders, /vendor/finance, admin via /admin, /admin/orders,
/admin/payouts) and record what each one shows. Compare against what a person in
that role must see. Also read the in-app notifications written for each role
(users/{uid}/notifications) and note which ones are missing, duplicated, wrongly
worded, or link to the wrong place.

Events, in lifecycle order (one test order per path, plus a two-shop order):
1. order paid (single shop, and two shops in one cart)
2. vendor confirms, ships, delivers
3. buyer requests cancellation before shipping; vendor tries to ship (must be blocked)
4. admin settles that cancellation (mock payment, refund method "test")
5. admin rejects a cancellation request; vendor ships afterwards
6. vendor requests cancellation; admin settles it
7. buyer requests a return after delivery; admin rejects it; buyer requests again;
   admin settles it with "item returned" confirmed
8. two-shop order where only one shop is cancelled (order must stay paid, the other
   shop's part unaffected everywhere)
9. payout recorded by admin for a matured order, then a cancellation after payout
   (vendor debt)
10. product submitted, approved, rejected; vendor suspended and restored
11. service booking created and its status changed

## For every event, check in every role's view

- the item is present where it should be, absent where it should not, and in the
  right tab or filter;
- counters, tiles and badges match the list (e.g. a dashboard count that includes
  cancelled orders is wrong);
- money figures agree across views (buyer paid, vendor earnings, balance, debt,
  payout preview);
- status words are the same thing called the same name on every side;
- the notification for that role exists, says who and what, and its link opens
  the right page.

## Output

`docs/audit/j6-flows.md`: one section per event, a small table per section
(role, view, expected, actual, OK or problem), then a combined findings table with
severity P0 (money or an order wrong or missing for someone), P1 (confusing or
inconsistent), P2 (polish), with a suggested fix for each. Clean up test data with
`node --env-file=.env.local e2e-orders.mjs clean` and report the "email failed"
count from the server log. Do not fix anything.
