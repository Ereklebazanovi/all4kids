Task J6, part 1 of 3: UI/UX audit of the buyer-facing site. Report only, no code changes.

Read AGENTS.md first, fully. It is the source of truth for this project (Georgian
children's marketplace, Next.js 16 App Router, Firebase, Bank of Georgia payments).
Its writing rules apply to everything you write, including the report: never use the
em dash character, and write the report in Georgian.

## Why this task exists

In the last week, real-money tests on production found bugs that the build, lint and
all e2e scripts missed, because none of them look at a page through a person's eyes:
- a guest's order became unreachable once the incognito window closed;
- an SMS link "all4kids.ge-ზე" opened as "all4kids.ge-", a domain that does not exist;
- a "cancel" control was a ghost button that looked like stray text;
- an admin dialog showed a generic "working" label for 3 seconds, then vanished with
  no confirmation, so nobody could tell if the money went back.

All of these are fixed. Your job is to find the rest of this kind on the buyer side
before handover. The one question for every screen: does a parent (think a 50-year-old
mother on a phone) understand what happened and what to do next?

## Hard rules

- Do NOT edit any file under src/, firestore.rules, or any existing script. Do not
  commit, push or deploy. Your only output is the report and its screenshots.
- Never touch production (all4kids.ge), real orders or real users. Work only against
  a local server on port 3100.
- Never run `bog-check.mjs live` or `sms-check.mjs live` (they spend real money).
- Test data must carry the `[e2e]` tag in its name (customer name, shop name,
  product name) exactly as e2e-orders.mjs does, so the existing cleanup finds it.
  At the end run `node --env-file=.env.local e2e-orders.mjs clean` and confirm it
  reports the leftovers it removed.
- Keep cost down: one pass, no repeated full runs. Stop the server and Chrome when done.

## Setup

1. `npm run build`
2. Start the server with paid channels off and mock payments on (bash syntax):
   `PAYMENT_TEST_MODE=true RESEND_API_KEY=re_bogus_never_delivers SMS_MODE=off VAPID_PRIVATE_KEY= NEXT_PUBLIC_VAPID_PUBLIC_KEY= npx next start -p 3100`
   The bogus Resend key means any mail that escapes the test filter fails with 401
   and logs "email failed". Count those lines at the end and report the number.
3. Drive the system Chrome over the DevTools protocol, no installs:
   `C:\Program Files\Google\Chrome\Application\chrome.exe --headless=new
   --remote-debugging-port=9222 --user-data-dir=<a temp dir>`, talk to it from Node
   with the built-in WebSocket. layout-check.mjs and blog-editor-check.mjs already do
   this; reuse their helpers, including the real UI login. Known traps, each of
   which produced false results before:
   - Use `Emulation.setDeviceMetricsOverride` for widths; `--window-size` alone crops.
   - Turn the cache off (`Network.enable` then `Network.setCacheDisabled`), or ISR
     pages show data from before your writes.
   - `scroll-behavior: smooth` is global: scroll with `behavior: "instant"`.
   - React 19 has no hydration signal: retry an action until it takes, fail loudly
     if it never does. Find a form through a field inside it, not
     `querySelector("form")` (that is the header search). `Input` omits `type`.
   - Never decide success by page text (Georgian hint text often already contains
     the words). Wait on `location.pathname` or a specific element.
   - Collect console errors (`Runtime.exceptionThrown`, `Log.enable`) on every page.
4. Create the data you need through the real API, the way e2e-orders.mjs does
   (makeVendor, makeProduct, checkout, pay with the mock page). You need orders in
   each of these states to see the private order page `/o/{code}` (the code is
   `linkCode` on the order document): paid and new (cancel box visible), cancel
   requested by buyer, shipped, delivered (return box visible), return requested,
   request rejected by admin (`action: "reject"` on /api/admin/orders/cancellations),
   cancelled and refunded. Use the mock payment flow only.

## Scope: every buyer-facing page, at 390px and 1280px

States where relevant: signed out, guest (anonymous session after starting a
checkout), signed-in buyer. Pages and flows:
- `/`, `/products` (age chips, category, brand, price filters, sort, search that
  finds results, search with zero results, pagination), `/products/[slug]`,
  `/services`, `/services/[slug]` (booking form), `/shops/[slug]`
- `/cart` empty and filled, `/checkout` (every validation error, email left empty,
  which is allowed now), `/checkout/pay/[id]`, `/checkout/success/[id]` for paid,
  pending and failed
- `/o/[code]` in every state listed above, plus an unknown code (must be 404)
- `/orders` signed out, as guest, signed in with orders, signed in with none,
  including the cancel and return dialogs
- `/login`, `/register`, `/forgot-password`, `/reset-password` (invalid code)
- `/become-partner` signed out and signed in
- `/community`, a post, new post, `/community/mine`, the contact-number flow
- `/blog`, one article, `/about`, `/terms`, `/privacy`, `/vendor-terms`
- the FAQ chatbot widget (open it, ask something), the 404 page, `/offline`

## What to look for

- A control that does not look like what it does (a button that reads as text, a
  link styled as a label), or a primary action that is hard to find.
- Any action with no visible result: no loading state, a disabled button with no
  reason, success that leaves no trace on screen, a dialog that closes silently.
- Error messages that are vague, in English, apologetic, or do not say what to do next.
- Dead ends: a state with no way forward or back.
- Layout: horizontal scroll, clipping, overlapping, text too small to tap, a fixed
  element covering content (note: the chat bubble bottom-right), broken images.
- Copy: em dashes, hardcoded product category names (forbidden, see AGENTS.md),
  inconsistent words for the same thing, system words a parent would not use.
- Links and phone numbers: every link must open the right place, `tel:` links must
  be valid.
- Console errors and failed network requests.

Already known, do not report: the company phone in the footer and legal pages is a
placeholder (task J3), demo product photos repeat (F3), the merchant name on bank
statements (J5).

## Output

Write `docs/audit/j6-buyer.md` in Georgian, with screenshots saved under
`docs/audit/j6-buyer/`. Start with a short summary (how many findings per
severity), then one table row per finding:

| # | გვერდი | ზომა | მდგომარეობა | სიმძიმე | რა არის არასწორად | რატომ აწუხებს მშობელს | შემოთავაზებული გასწორება | სქრინი |

Severity: P0 blocks buying, paying, cancelling or returning, or misstates money;
P1 confuses a person or hides what happened; P2 polish. Put P0 first. After the
table, list the pages you checked and found nothing wrong with, so coverage is
visible, and the count of "email failed" lines from the server log. Do not fix
anything; stop after the report.

Shell note: if your shell is PowerShell, run the server line from Setup step 2
through bash exactly as written (for example `bash -c "PAYMENT_TEST_MODE=true ...
npx next start -p 3100"`). In PowerShell, assigning an empty value like
$env:VAPID_PRIVATE_KEY='' deletes the variable, and Next.js then loads the real
value from .env.local, which silently turns a test server into one with live keys.
After the server starts, confirm the log shows the test-mode behaviour before
creating any data.
