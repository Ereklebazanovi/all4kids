<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# all4kids.ge

Georgian multi-vendor marketplace for children's products and services.
Next.js App Router + TypeScript + Tailwind v4 + Firebase (Auth/Firestore) + Cloudinary.

## Writing rules (non-negotiable)

- **Never use the em dash character (—) anywhere**: not in UI copy, comments,
  commit messages, or replies to the user. Use a comma, a colon, or two sentences.
- All user-facing copy is in Georgian. Code identifiers and comments about
  mechanics stay in English where that reads more naturally, but explanatory
  comments are written in Georgian to match the existing codebase.
- Name things the way a person recognizes them, not the way the system is built.
  A vendor manages "შეკვეთები", not "subOrders".
- Errors say what went wrong and what to do next. No apologies, no vagueness.
- **Never list product categories in hardcoded copy.** What vendors upload is not
  known in advance, so any sentence naming specific categories becomes false.
  Sell the mechanism instead (many verified Georgian shops, search by the child's
  age, one cart, one payment). Category names appear only where they are rendered
  from Firestore.

## Design system

The single source of truth is `src/app/globals.css`. Never hardcode a hex value,
a font stack, a radius, or a shadow in a component. If a value is missing from
the token set, add it to `globals.css` first.

### Color

The target is clean, bright, airy. Earthy, dusty, and vintage tones are banned
outright: brick, spruce, mustard, and warm sand all read as autumn, and autumn
is wrong for a children's marketplace. If a new tint looks like it belongs on a
coffee bag, it does not belong here.

| Token       | Role                                                        |
| ----------- | ----------------------------------------------------------- |
| `primary`   | Deep lilac `#5c24bc`. Brand and the main action. Nothing else. |
| `secondary` | Clean blue `#2463eb`. Structure, links, admin panel accent.  |
| `accent`    | Sun `#fbbd23`. Highlight and "needs attention" only.         |
| `mint`      | Semantic success `#059467`. Money in, delivered, approved.   |
| `sale`      | Coral red `#d52035`. Sale badges and destructive only.       |
| `berry`     | Pink `#ea57a1`. Decorative surfaces only, never a status.    |
| `leaf`      | Grass green `#387f14`. Decorative surfaces only, never a status. |
| `gray`      | Neutral, slightly cool ramp. Never use a warm or beige gray. `500` is deliberately a touch darker than the ramp's own step, so it clears AA on the page ground. |

**Red is a job, not a brand.** `primary` used to be red and did three jobs at
once: brand, sale, and delete. Every main button therefore spoke in a warning
tone. The red now lives in `sale`, where that association is an asset. Never
reach for `sale` to make something look important.

**Light steps (50-400) are surfaces and highlights. Dark steps (600-900) are
text and buttons. 500 is the in-between and often fails AA against white**, so
white text on a colored fill starts at 600.

**A surface that is meant to read as colour starts at 100, never 50.** The 50
step of every family sits between 0.04 and 0.08 saturation, and below roughly
0.10 the eye stops separating a tint from white. This is not a small
preference, it is the difference between a change landing and not existing.
The first warming pass was built entirely on 50: the page ground, the age
chips, the category cards. Every pair cleared AA, every number was right, and
the founder's verdict was "nothing has changed", which was simply true. Five
invisible tints show exactly as much colour as five white cards. Use 50 for
what it is good at, a whisper behind dense text, and 100 or 200 when the
colour itself is the point.

The lesson generalises past colour: **contrast measures legibility, not
visibility.** A ratio cannot tell you whether anyone can see the thing, and
optimising for contrast alone actively rewards the palest option. That is why
`contrast-check.mjs` now asserts a saturation floor alongside AA.

`mint` and `sale` are semantic at their saturated end (500 and above) and must
never be used decoratively there. Their 50/100 tints are ordinary surfaces and
may be used freely. `berry` and `leaf` are the opposite: decorative only, they
must never encode a state.

**There are two greens and confusing them is the one mistake this axis exists to
prevent.** `mint` means "money in, delivered, approved" and nothing else.
`leaf` is the decorative green: age chips, community board tiles, the category
cards on the home page. Reaching for `mint` to make a surface look fresh spends
the status colour on decoration, and a green badge that means two different
things means neither. That is exactly what the giveaway tile and badge used to
do, and why they now say `leaf`. The two are deliberately kept apart by hue as
well as by rule: `mint` is emerald, `leaf` is grass, yellower.

Green carries more luminance than any other hue (0.7152 of the total), so a
green at "600 darkness" comes out far lighter than a blue or a purple at the
same step: white text on `mint-600` measures 3.86 and fails. `leaf-600` is
deliberately dark enough that white clears AA on it (4.98), so the rule above
stays true on this axis too and a future button does not fail quietly.

Page background is `var(--page)` (`#ebf9dd`), cards and the home hero are pure
white. Those two tones deliberately differ: on an all-white page a white card
disappears, and that separation is what makes the interface feel airy rather
than flat.

The page went cool `#f8fafc` to `#f5fcf2` to `#ebf9dd`, and the middle step is
the instructive one. It was matched to the old tone by luminance so that no
text contrast would move, which was a correct calculation and the wrong answer:
at 0.04 saturation it was green only to an eyedropper. `#ebf9dd` is 0.112 and
actually reads as green. It cost one thing and that thing is paid: `gray-500`
was darkened to `#636f83` so secondary text still clears AA on it. That gray
had been failing AA on the page ground at 4.35 well before any of this, so the
deeper background did not introduce the problem, it forced someone to look.

`manifest.ts` repeats that value as the PWA splash background because a web
manifest cannot read CSS. It is the one copy of `--page` in the project and
`contrast-check.mjs` compares the two.

Every foreground and background pair in the token set clears WCAG AA (4.5:1).
If you introduce a new pair, measure it before shipping it: `node contrast-check.mjs`
reads the tokens straight out of `globals.css` and does the measuring, so the
numbers quoted in comments cannot drift away from the values that ship.

### Typography

- `font-display` (Noto Serif Georgian) for `h1`/`h2`/`h3` and stat values.
  Applied automatically by the base layer, do not re-declare per component.
- `font-sans` (Noto Sans Georgian) for everything else.
- `font-mono` (Geist Mono) only for IDs and hashes.
- **Any font must carry Georgian glyphs.** Geist, Inter, and most Latin-only
  faces silently fall back to a system font and make the whole page look broken.
- Add `tnum` to any element with aligned digits (prices, tables, counters).
- `label-caps` is the small uppercase eyebrow label utility.

The one place a literal color may appear outside `globals.css` is the Open
Graph image, and even there it is not written by hand: `opengraph-image.tsx`
is drawn by a separate engine that cannot see the stylesheet at all, so it
reads the `--color-*` values out of `globals.css` at render time and throws if
a token is missing. Silently falling back to a default would produce a card
that only looks wrong once somebody shares a link.

### Shape and motion

Colour alone did not fix the "too cold, too black and white" note, and the
reason is worth keeping: the page was five square slabs stacked vertically, so
warming the background only changed its temperature, never its rhythm. These
four pieces carry the cheer, and all four live in `globals.css`.

- `arc-b` / `arc-t` give a section an elliptical edge (`50% 3.5rem`), so the
  white hero settles into the page instead of being cut off with a straight
  line, and the promises band reads as a ribbon rather than a box. The radius is
  elliptical on purpose: a circular one turns into a half-circle on a narrow
  screen and eats the corners. This is the one place large rounding is allowed,
  which is why it is a named utility and not a `rounded-*` class you could
  reach for by accident. Heavy rounding on every surface is still out.
- `body::before` lays a fixed, very faint two-grid dot texture over the page
  ground. Flat colour is exactly what "just a colour on the background" means;
  the dots make it a surface. It is `fixed`, so content scrolls over it and the
  page gains depth without the gradients and decorative shadows this project
  avoids, and it sits at `z-index: -1`, so it shows only in the gaps between
  sections. White cards, the blue band and the dark block are opaque, so it can
  never land behind a product photo.
- `drift` / `drift-slow` move a decorative shape a few pixels over 9 to 14
  seconds. A decorative shape that never moves is a stain; a fast one is a
  banner ad. Both respect the global `prefers-reduced-motion` switch already
  set in `@layer base`, so neither re-declares it.
- `src/lib/age-tints.ts` gives each of the six ages its own tint. Age is the
  parent's main filter, and a colour gives it an address: "3-6" is always pink,
  so the eye finds it on the second visit instead of re-reading six labels. The
  list has flipped twice, from six random colours (a rainbow) to one tone (a
  silent grey strip) to six ordered ones, where neighbours are deliberately from
  different axes. It is a module and not a constant in `AgePicker`, because the
  catalogue filter reads the same list: two copies would drift apart on the
  first edit, and that drift removes the only benefit the colour exists for. The
  catalogue's selected chip stays a filled `primary-600`, since a pale tint and
  a solid fill never get confused, while two coloured states would.

### Components

Compose from `src/components/ui/` instead of writing new markup:

- `Button`, `ButtonLink` with variants `primary | secondary | outline | ghost | danger`
- `Field`, `Input`, `Textarea`, `Select` for all form controls
- `Container` (`wide | narrow | form`), `Card`, `Badge`, `Notice`, `EmptyState`,
  `Skeleton`, `SectionHeading`
- `PanelShell`, `PanelHeading`, `StatTile` for the vendor and admin panels
- `PhotoGallery` (`src/components/catalog/`) wherever a listing's photos are
  shown: one `scroll-snap` strip that thumbnails, swipe, arrows, keys and the
  full-screen view all drive, so the browser does the touch handling. The old
  pages showed extra photos as 80px images that did nothing, which the
  founder's team found on the first product with two photos. The main photo
  there is `crop="limit"` on white, whole and never cut, because a parent
  studies the item on that page; cards stay a filled square for an even grid.
- `PhotoFramer` (`src/components/`) is the square frame a photo passes
  through before upload wherever the site draws it square: product and
  service photos, shop logos, category covers (`frame` on `UploadWidget` /
  `ImageUploader`). Drag, slider, two-finger pinch, wheel and arrow keys move
  one frame measured in source pixels, and "მთლიანად ჩატევა" puts the whole
  photo on white. What is in the frame is drawn and uploaded, so every place
  shows the same thing. Cloudinary's `g_auto` was already on (next-cloudinary
  adds it to every `fill`) and a photo was still half cut, because only the
  shop knows what matters in it. The frame stops at `minSide`, so zooming
  in cannot produce a blurred photo, and thread evidence deliberately has no
  frame: a cropped photo is weak evidence.

Panels are information design, not documents: summary tiles first, state encoded
as a `Badge` as well as text, one clear next action per row.

### Things this project deliberately avoids

Gradient heroes, everything centered, emoji as section markers, heavy rounding
on every surface, decorative numbered steps, and shadows used as decoration
rather than elevation. Light theme only for now, chosen so product photography
reads consistently.

## Catalog structure

Three layers, and mixing them up is the fastest way to ruin the catalog.

**1. Categories: two levels, platform-owned.** A parent (stable, roughly 8 of
them) and children under it. A product always points at a child via
`categoryId`. Filtering by a parent automatically includes every child, see
`categoryIdsForFilter` in `src/lib/taxonomy.ts`. Only an admin can create,
rename, or delete a category, from `/admin/categories`. Vendors choose from the
list and can submit a `categoryRequests` document asking for a new one, which
keeps them unblocked without letting the taxonomy fragment into
"სათამაშო" / "სათამაშოები" / "საბავშვო სათამაშოები".

**2. Attributes: cross-cutting, where the real filtering value is.** `ageGroups`
(a product can belong to several) and `gender` on the product, plus optional
`brand`. These cut across categories, so "3-6 წლის გოგონასთვის" returns clothes,
toys, and books together. Age is the primary filter for a children's
marketplace: parents shop by age, not by category. Both are required in the
vendor form but optional in the type, because products created before these
fields existed do not have them.

**3. Tags: free text, SEO long tail.** Vendors type whatever they want. Tags feed
search only, never the main filters, so the mess stays contained.

**Brands are a filter option, so the option list is written, not derived.**
Building the brand dropdown from the products themselves would mean scanning the
collection on every catalog load, so the list lives in `settings/catalogFacets`
and `rememberBrand` (`src/lib/server/products.ts`) appends to it with
`arrayUnion` at the moment a product is approved, plus on any later edit that
leaves it approved. Approval, not save: the catalog only shows approved
products, and offering a brand that returns nothing is the exact flaw that made
brands parent-scoped in the first place. That is also why resubmitting a
rejected product does not register the brand. One gap is left and
it is deliberate: a brand whose last approved product disappears stays in the
list and returns nothing. `node seed-catalog.mjs backfill` rebuilds the list
from scratch and fixes it.

Home page and the header bar show parents only. Children appear as a second row
inside the catalog once a parent is selected.

## Architecture rules

- **Money and stock never move on the client.** Order creation, payment results,
  and payouts run through Route Handlers backed by `firebase-admin`
  (`src/lib/server/`) inside Firestore transactions. Prices are always re-read
  from the database, never trusted from the request body.
  Product edits send the stock seen when the form opened together with the entered
  stock. The server applies only their difference to current stock in the same
  transaction as the edit, so concurrent sales and reservations are preserved.
- **A money field is never changed with `FieldValue.increment`.** Firestore
  adds doubles with no rounding, and the live 10 tetri test stored
  `0.009999999999999995` as a vendor's balance. The residue grows with every
  payment, cancellation and payout, and a `> 0` check then shows "0.00 ₾ debt"
  where there is none. `pendingBalance`, `payoutDebt` and `refundedAmount` are
  read inside the transaction, summed in code and passed through `money()`;
  the transaction is what makes that safe against a concurrent write, exactly
  as it is for stock. Counters such as `cancelCount` are integers and may keep
  `increment`. Scenario 18 of `e2e-orders.mjs` uses tetri prices chosen so the
  old code fails every assertion, because every other scenario uses whole lari
  and that is precisely why none of them caught it. `node --env-file=.env.local
  balance-check.mjs` recomputes each balance from its sub-orders and rounds
  residue left by the old code (`apply` writes); a real mismatch is reported
  and never touched.
- **Card payments go through Bank of Georgia, and a payment result arrives by
  two roads that meet in one function.** `PAYMENT_TEST_MODE=true` keeps the
  mock page (`/checkout/pay/[id]`), which the e2e scripts need because they
  have no card; anything else opens a real BOG order (`src/lib/server/bog.ts`)
  and sends the buyer to the bank. The first road is the signed callback
  (`/api/payments/bog/callback`), verified with SHA256withRSA on the **raw**
  body before `JSON.parse`, because re-serialising changes spacing and number
  forms and a genuine callback would fail. The second is the return page
  asking the bank itself (`/api/orders/[id]/verify`), because the buyer
  usually lands before the callback, and the old page told a person who had
  just paid that the payment failed. Both end in `settle()`, which checks
  that the bank order id, our order id and the amount all match before
  calling `applyPaymentResult()`, and that function is idempotent, so the two
  roads arriving together is safe. Two rules hold it up. **`BOG_TTL_MINUTES`
  must stay below `ORDER_TTL_MS`**: our sweep expires an order and returns its
  stock at 30 minutes, so a bank page still open after that would charge for
  an order that no longer exists; the bank closes its page at 15, and
  `bog-check.mjs` asserts the ratio. And **a bank failure releases stock at
  once**: if the bank cannot open a payment, the order is marked failed on
  the spot instead of holding the last unit for half an hour. The signature
  check, status mapping, basket maths and callback origin live in plain
  `src/lib/bog-wire.mjs` for the same reason the SMS rules do.
- **A refund goes to the bank first and into our books second, and the
  idempotency key is what makes a retry safe.** The admin confirms a
  cancellation or a return once, and `cancelWithRefund`
  (`src/lib/server/refunds.ts`) refunds that shop's share at the bank, then
  runs the `cancelSubOrder` transaction. The reverse order was the old bug in
  another form: books corrected, the buyer told "money is on its way", and
  the money moved only if somebody remembered to log in to manager.bog.ge.
  Bank first means a refusal changes nothing and the row stays in the queue.
  The opposite failure, bank refunded and our write failed, is closed by
  `refundIdempotencyKey`: it is derived from order and shop, never random,
  so a second press or two admins at once send the same key and the bank
  replays its answer instead of paying twice. `refundStartedAt` is written
  before the bank call so the next press knows it is a retry, but **only
  after `planRefund` agrees** (`beforeSend`): written earlier, a refused plan
  left a false "sent to the bank", blocked the rejection, and made the next
  press a "retry" that skipped every check. After 24
  hours the automatic path stops and asks for a check in manager.bog.ge,
  because the bank does not document how long it keeps a key. `planRefund`
  reads the receipt first, because a started refund cannot be cancelled: it
  refuses another order's receipt, more than is left, an unfinished payment,
  and a partial refund on a method the bank cannot partially refund (only
  card, Apple Pay and Google Pay can; BOG authorization and instalments
  cannot). Full or partial is decided by the order total, not the receipt,
  so the body is identical on every retry, and a full refund sends no
  `amount`, which every method accepts. "Refunded manually" stays as a
  fallback and is recorded as `method: "manual"`. Two rules live in the
  transaction, not only in the dialog: a paid sub-order cannot be cancelled
  without a refund record, and a buyer return cannot be settled until the
  **shop** confirms the item came back, or the buyer keeps both the item and
  the money. The shop presses "ნივთი დამიბრუნდა" in its own panel and gives
  a **verdict, not a condition** (`returnConfirmation.verdict`): `agree`,
  or `dispute` with a required written reason, which is the shop's written
  answer that vendor terms 11.2 ask for. The first version asked for the
  item's condition, and "damaged" meant two opposite things in one button:
  "the defect the buyer describes is real" (refund, terms 10.9) and "the
  buyer broke it" (a dispute). The live test of 1 Nov showed it green and
  refunded like any other. The shop is the one holding the parcel, and the
  old admin checkbox ("I checked with the vendor by phone") left no trace
  of who said what. Only the shop's own uid can answer, never an admin on
  its behalf. **Without the shop's agreement the money moves only on the
  admin's written reason** (`returnOverride`, stored with their uid):
  that covers a shop that never answers while the buyer holds a postal
  receipt, and a dispute the admin settles for the buyer after hearing both
  sides in the thread. A blank reason is refused in
  `assertReturnSettleable`, which the refund precheck and the
  `cancelSubOrder` transaction both call. Rejecting a return the shop
  already holds tells both sides the item goes back to the buyer, since
  "the item stays with the buyer" would be false by then. A return never restores stock, while a
  cancellation does: a cancelled parcel never left the shop, a returned item
  was with the buyer and may come back damaged (the live test of 20 Oct put a
  "damaged" return straight back on sale), so the vendor adds it back
  themselves if it is still sellable. An unpaid sub-order gets neither the "money
  is on its way" text nor the paid SMS, since both would be false. The
  queue can also **reject** a request (`rejectSubOrderRequest`): no money
  moves, the request closes, and the reason is stored on the sub-order
  (`rejectedRequest`) as well as notified, because a buyer without email
  only ever sees it on the order page. Before this, an unfounded request sat
  in the queue forever and kept the vendor from shipping. A request whose
  refund already reached the bank (`refundStartedAt`) cannot be rejected,
  since that would delete the one record saying money may be in flight.
- **A write that somebody else must hear about belongs on the server.** Saving a
  product or a service puts it in the moderation queue, and the admin has to be
  told: writing a notification for another user is something the browser cannot
  do and must never be able to do. So both go through
  `/api/vendor/products` and `/api/vendor/services`, and `firestore.rules`
  closes client writes to those two collections (the vendor's browser keeps only
  the quick stock edit and delete). Two more things came with the move. The
  vendor readiness check became a real barrier instead of a hidden form, and
  `status`, `vendorId` and every denormalized field are now written by the
  server, so the request body cannot claim them. `src/lib/listing-input.ts`
  holds the form contract both sides read.
- **Editing an approved listing never takes it off the site.** Until 3 Nov
  2026 a change to the name, description, photos or safety warning sent an
  approved product back to moderation, and it vanished from the catalog until
  an admin pressed approve. The protection was right, the price was not: the
  founder's team added one photo and watched a selling item disappear, over a
  weekend that is days, and a shop learns to stop improving its listings. Now
  those four fields of an approved (or suspended) listing are held in
  `listingRevisions/{kind}__{id}` (`src/lib/server/listing-revisions.ts`)
  while the approved version stays live and keeps selling; price, stock and
  everything else still apply at once. The revision lives in its own
  collection, closed to the client for reads too, because `products` is
  `allow read: if true`: on the product document an unreviewed text or photo
  would be readable by anyone before the admin saw it. The listing carries
  only `changesPendingAt`, so the vendor list shows a badge without reading
  the collection, and `searchTokens` keep coming from the live name, or the
  item would be found by words nobody approved. The vendor's form opens with
  the pending version (`GET /api/vendor/products/[id]`), otherwise a price
  fix would quietly write the old content over it; saving the live content
  again withdraws the change. The admin sees both versions side by side under
  "ცვლილებები" (`/api/admin/revisions`); approving publishes and recomputes
  the tokens, rejecting keeps the old version and stores the reason on the
  listing (`changesRejection`) as well as notifying it. A new listing and a
  rejected one being resubmitted still wait for approval before they show,
  exactly as before. The morning cron (`nudgeModeration`) puts anything
  waiting more than a day, new listings included, in the admin digest,
  because an admin who never opens the queue is the same silence as a shop
  that never ships.
- **Inaction is a state the system must notice, because nobody else will.**
  The most common marketplace complaint is not a bug but silence: "I paid
  and nothing happens". A shop got one SMS for a new order and nothing
  after, so an order it never confirmed, a parcel it never shipped, or a
  return it never answered sat until somebody happened to open a list. The
  pre-handover review of 1 Nov 2026 found three such holes, and the rule
  behind them is worth more than the fixes: for every flow, ask what
  happens when the person whose turn it is does nothing. The morning cron
  (`nudgeStaleOrders`, `src/lib/server/order-nudges.ts`) now reminds the
  shop once per stage (unconfirmed 2 business days, confirmed and unshipped
  3, shipped and unmarked 7 days, a return unanswered 5) and sends every
  admin one digest of everything still stuck, buyer cancellations waiting
  on the admin included. Once per stage is stamped in `nudgedAt` before the
  notification goes out, so a failed send is not repeated every morning;
  the admin digest repeats daily on purpose, since it is the admin's list.
  What counts as stuck is decided in plain `src/lib/order-nudges.mjs` and
  checked offline by `node nudge-check.mjs`, weekends included, for the
  same reason the SMS and bank rules are plain files. The queries reuse the
  payout and request indexes, so no index had to be deployed. The second
  silence is the bank's: an abandoned BOG payment sends no callback
  (measured on a live order), so its reserved stock waited for the next
  checkout or the daily cron and the last unit read "sold out" until
  morning. Vercel's cron is daily on this plan, so `/api/cron/release-stock`
  is called every 30 minutes by `.github/workflows/release-stock.yml`, which
  needs the repository secret `CRON_SECRET` (the same value as in Vercel)
  and skips quietly without it. Thirty minutes is the free private-repo
  budget, not a guess. The e2e scenario runs the morning check with
  `?vendors=` so a test against the live database never reminds a real shop.
- **A shop's bank account is written on the server only, because changing it
  quietly is how a stolen shop account turns into stolen money.** The
  payouts themselves are safe by construction: the site never sends money
  to a shop, an admin does it by hand in the bank, and the only money the
  site moves on its own is a refund to the card that paid. That leaves one
  lever for an intruder in a shop account: swap the IBAN and wait for the
  next payout. So `payout` is out of the vendor's writable keys in
  `firestore.rules`, `/api/vendor/payout` (`setPayoutAccount`) is the one
  way in, and every real change notifies both the admin (shop name, old and
  new last four digits) and the owner by email, which a stolen session
  cannot redirect. Saving the same account again writes nothing and sends
  nothing, because the profile form submits it on every save.
  `payout.changedAt` is stamped only when an existing number is replaced,
  never on first fill or a name correction, and the payouts page warns for
  30 days after it: call the shop on the number you already know before
  sending money. The server enforces the rule, not the form: a client
  write to `payout` is refused by the live rules.
- **`notify()` is the only entry point, and it owns the channels.** Every event
  writes one notification, and the recipient's channels are decided in that one
  function: in-app always, email through Resend (`src/lib/server/email.ts`)
  whenever `RESEND_API_KEY` is set, web push (`src/lib/server/push.ts`) to
  whoever turned it on, and SMS through smsoffice.ge (`src/lib/server/sms.ts`)
  on seven events. Never send a message from a route handler directly, or the
  channels start telling different stories about the same event. All three
  outbound channels go out inside `after()` so a slow provider cannot delay a
  payment or a save, email reuses the user document `notify()` has already
  read, and a missing key is a silent no-op rather than an error. Every type is
  emailed on purpose: choosing a subset means a second table that drifts behind
  the event list, and today's volume makes the extra mail harmless. If that
  changes, filter it there and nowhere else. **An admin notification must
  name the person or shop behind it**, and not only for the admin's sake:
  `sendEmail` drops test mail by finding `[e2e]` in the text, every test
  buyer, shop and author carries that tag in their name, and admins are the
  one set of recipients with real addresses. The paid-order notice once said
  only a number and a sum, so the tag never reached it, and a single
  `e2e-orders` run mailed the real admins dozens of "new order" letters for
  orders the test then deleted. To check a change here without risking a
  real letter, start the test server with a bogus `RESEND_API_KEY`: a mail
  the filter misses fails at Resend with 401 and logs `email failed`, while a
  caught one logs `email skipped (test content)`, so the log counts leaks and
  delivers none.
- **Every buyer message links to the order's private page, `/o/{code}`,
  because `/orders` only works in the browser the order was placed in.** A
  guest order belongs to an anonymous session; close the incognito window or
  pick up another phone and the order is unreachable, and a person signed in
  with another account sees that account's orders instead. The founder hit
  exactly this on a live test. The link opens without signing in and offers
  the buyer's two rights: a cancellation request before shipping (terms 9.1,
  which the cart already promised with no button behind it) and a return
  request within 14 days. Both land in the same admin queue and money still
  moves only on the admin's confirmation. Four decisions hold it up.
  **The link rides in the SMS, not just the email**, because parents live in
  their phone and many never open the mailbox the form made them type;
  `sms-check.mjs` proves both texts that carry it stay one message (receipt
  58, worst-case shipment 66), and the cancellation SMS deliberately has no
  link because it would split. **The code is random, never the order id**:
  vendors, the bank and logs all see the id, so an id-keyed page would let a
  vendor file a cancellation in the buyer's name. It lives in `orderLinks/
  {code}`, closed to the client for reads too, since that collection is a
  list of every order's key, and it is created lazily on the first message,
  so older orders get one on their next notification. **The page shows no
  address, phone or email**: a link can be forwarded, and those are exactly
  the fields a forwarded link has no use for. A forwarded link can still file
  a request, which is accepted on purpose: a refund only ever returns to the
  card that paid. **Actions are POST behind a dialog**, because mail scanners
  open links on their own. Matching guest orders to an account by email was
  considered and rejected: registration does not verify addresses, so anyone
  could sign up with a stranger's email and read their address and phone.
  A pending cancellation also blocks the vendor from marking the parcel
  shipped (`setSubOrderStatus`), or the buyer would receive an item they
  cancelled while the money went back anyway.
- **A request has a written thread, because a phone call leaves no record.**
  The founder's note on the returns guide (30 Oct 2026) asked for written
  evidence: the details of a cancellation or a return were agreed by phone,
  and in a dispute nobody could show who said what. An admin-only journal
  was considered and rejected, because it records the admin's account of
  the call, which is exactly the burden of proof the founder wanted off the
  admin. So every sub-order with an open request gets one thread shared by
  the buyer (from `/o/{code}`, no sign-in), the shop (vendor panel) and the
  admin (queue and order detail), stored in
  `requestThreads/{orderId}__{vendorId}` (`src/lib/server/request-threads.ts`).
  Messages are append-only: there is no edit and no delete anywhere, since a
  thread that can be corrected is not evidence. Writing is allowed only
  while a request is open, because this is the request's thread and not a
  general buyer and shop chat; after the request closes the thread stays
  readable. The collection is closed to the client for reads as well as
  writes, because a guest buyer has no account a rule could check, so all
  three sides go through API routes. The sub-order carries only
  `messageCount`, so the panels know there is something to show without
  reading the thread on every card. Each message notifies the other two
  sides through `notify()` (in-app, email, push) and **never by SMS**:
  every SMS costs money and a conversation produces many. The price of that
  choice is shown on screen instead of hidden: a buyer without an email sees
  a reply only when they open their link, and the shop's and admin's
  composer says so. A forwarded link can write too, which is bounded by 100
  messages per thread, and an identical message from the same side within
  five minutes is a double click and is not written twice.
  Photos joined on 3 Nov 2026 at the founder's request, because in a
  dispute a picture of the damage is the strongest evidence: up to three per
  message, stored as Cloudinary public ids and never as URLs, so a message
  can never point outside our account, and append-only like the text.
  `cleanPhotos` accepts exactly the shape `signUpload` signs for a thread,
  `evidence/` plus 20 hex characters, so a catalog image or a file somebody
  uploaded for another purpose cannot be passed off as evidence. A delivery
  URL is unguessable but not private, and a parcel label carries an address
  and a phone, so the composer says those must not show; signed private
  delivery is the next step if that is ever not enough.
- **Every upload is signed by the server, one file per signature.** The
  browser still sends the file straight to Cloudinary, but until 3 Nov 2026
  it did so through an unsigned preset whose name ships in the page source,
  with no format, size or count limit on it. Anyone could fill the account,
  and the free plan running out takes down every image on the site, product
  photos included. Now `UploadWidget` asks `/api/uploads/sign`
  (`src/lib/server/uploads.ts`) for a ticket per file, and the server
  decides who may upload: an account (`hasAccount`, for the same reason the
  board needs one: a guest session is free, so a ceiling counted on it
  resets for free), or a buyer holding an order link whose request is still
  open, which is the one place a person without an account needs a camera.
  It signs one random `public_id` with `overwrite: false`, so a ticket
  cannot replace someone else's file and cannot be reused for a second one,
  and it counts per day in `uploadQuota`, charged before signing, inside a
  transaction, and closed in `firestore.rules` like every other ceiling.
  **A ceiling must stop a bot and never a real person on their busiest
  day**, so each number is sized for that day: 150 for an ordinary account,
  1000 for an approved shop or an admin (a shop puts its catalog online in
  one sitting, five photos a product, and both roles are granted by an
  admin, so a bot cannot reach them), 30 per order link, link codes hashed.
  Failed attempts count, which is part of why the shop number is generous.
  The widget also removes the failure a legitimate user hit most often,
  long before signing existed: the free plan refuses a file over 10 MB or
  over 25 megapixels, and many phones shoot 48 to 200, so a large photo is
  redrawn in the browser to at most 2560 px before it is signed (a format
  the browser cannot read, HEIC in Chrome, goes as it is, since Cloudinary
  can). It prepares first and signs second, so a rejected file never
  spends the quota, and it retries a network failure once with the same
  ticket, which `overwrite: false` makes safe. The preset itself must be
  set to **Signed** in the Cloudinary console: until that switch the old
  open door still works, and the code alone closes nothing. There is
  deliberately no allowed-format list on the preset: the signature already
  closes the door, and a list is one more way to refuse a real parent's
  photo. Scenario 23 of
  `e2e-orders.mjs` makes one real signed upload and deletes it, because
  only Cloudinary can say whether a signature is valid, and the screens
  check uploads a real 30 megapixel image through the widget and asserts
  what Cloudinary stored.
- **"Has a uid" and "has an account" are different questions, and `hasAccount`
  is where the difference lives.** Anonymous sign-in is deliberately on
  (`startGuestSession`), so a guest token is as real as any other and
  `getUidFromRequest` returns a uid for it. That is correct for buying: an
  order and a booking belong to a guest by design, and gating those would
  break guest checkout, which is the reason anonymous auth exists here. It is
  wrong wherever **identity** is the point rather than ownership, and the
  measured proof was the vendor application: an anonymous session got a 200
  and `vendors/{uid}` was written with no `users/{uid}` beside it. Three
  things followed. The shop lived in one browser's storage, so clearing data
  or switching phone destroyed it permanently, with no email, no password, no
  way back to an anonymous uid, and password reset powerless by construction.
  The owner could never be told they were approved, because `notify()` filters
  recipients by whether `users/{uid}` exists, no address existed for mail, and
  `vendor.approved` carries no SMS. And `acceptedTerms` is the only evidence
  of a contract with a vendor, so binding it to an unrecoverable anonymous
  session erases the very party we agreed with. The same check now guards
  posting to the community board, where the three-active-post ceiling counts
  per uid and a fresh guest session reset it for free, and the board's author
  name fell back to "მშობელი" with nobody behind it. `/community/contact` had
  this right first; the other two simply never got it. Remember that a UI gate
  is not this check: `/become-partner` reads `isSignedIn` so twenty fields are
  not filled in vain, but the barrier is the server, as always here.
- **The password reset is the one email that does not go through `notify()`,
  and the reason is the rule, not an exception to it.** `notify()` exists so
  that one event tells one story across every channel a *recipient* has. A
  password reset goes by definition to somebody who cannot sign in: an in-app
  notification they can never open and a push to a device they cannot
  authenticate are not the same story told twice, they are noise written to a
  document the person will never reach. So `sendResetEmail`
  (`src/lib/server/password-reset.ts`) calls `sendEmail` directly, and it is
  the only thing in the project allowed to. **Firebase's own
  `sendPasswordResetEmail` is deliberately not used**: its link lands on
  `all4kids-7dee8.firebaseapp.com`, and a stranger domain is exactly the
  signal people are taught to distrust at the precise moment they are checking
  whether a reset mail is genuine. Firebase still *makes* the link
  (`generatePasswordResetLink`); we take only the `oobCode` out of it and hang
  it on `/reset-password`, so the token, its lifetime and its storage stay
  Firebase's problem, which is the one part a hand-rolled version could only
  lose at. Two traps are already paid for. `generatePasswordResetLink` does
  **not** report an unknown address cleanly: it throws `auth/internal-error`
  with `INTERNAL ASSERT FAILED`, indistinguishable from a real fault, which
  made an unknown address answer 502 while a real one answered 200, a perfect
  account-enumeration oracle; `getUserByEmail` is checked first because it
  says `auth/user-not-found` plainly, and matching on the message string was
  rejected because an SDK update would silently reopen the hole. The second is
  worse and is why a Google account never receives a reset link at all:
  `confirmPasswordReset` **strips the federated provider**, measured, going
  from `['google.com']` to `['password']`. A parent who signed up with Google,
  forgot a year later and pressed "forgot password" would lose the button they
  had always used, so asking for help would leave them worse off. Such an
  account gets a different letter telling it to use the Google button, and the
  HTTP response is byte-identical, so the distinction is visible only to
  whoever actually owns the inbox.
- **That route's three ceilings each have one job, and the split between them
  is the part worth keeping.** It is the only unauthenticated route in the
  project that sends mail, so `passwordResets` holds `ip:{day}:{sha256}`
  (20/day), `addr:{sha256}` (5/day) and `sent:{day}` (200/day). Only the IP
  counter tells an attacker apart from a user; the other two merely bound
  damage. **`sent:` counts letters actually sent, never requests, and that is
  a fix rather than a detail**: counting requests meant two hundred invented
  addresses could switch password recovery off for every real user that day
  without sending a single email, which is a free denial of service. The
  request ceilings are charged before the account lookup, so a spray cannot
  flood Firestore either; the send ceiling is charged after it. Everything is
  hashed, because a list of who asked is a list of addresses and of IPs, and
  it is closed in `firestore.rules` for the same reason `contactViews` is.
- **SMS is the one channel that costs money, so it is the one channel with a
  subset, a ceiling, and an off switch.** A Georgian message is Unicode, which
  means one SMS is 70 UTF-16 units, not 160, and the 71st character silently
  buys a second message. So seven events carry it and nothing else: the buyer's
  order receipt, the vendor's new order, the buyer's shipment, the buyer's
  cancellation, the buyer's completed return, a rejected buyer request, and
  the service vendor's new booking. The last two buyer ones were added after
  the live order of 20 Oct 2026: email is optional at checkout, so without
  an SMS a buyer never learned the request was refused and waited for money
  that was not coming, and a completed return was texted as "cancelled",
  which is the wrong story for someone who just sent an item back. The
  rejection carries the `/o/` link because the reason only fits there. The texts live in
  `src/lib/sms/events.mjs`; an entry without an `sms` field sends nothing,
  which is the default every other event gets. **No figure ever appears in an
  SMS.** The vendor's cut and the refund amount are both in the in-app
  notification and the email, where there is room and context; the text
  carries the event and the identifier. That is a rule, not a budget
  accident: a number is the first thing a longer shop name pushes past 70. `SMS_MODE` is `off`
  unless it spells `dry` or `live`, because on a paid channel the default state
  is silence, and `SMS_ALLOWLIST` is what keeps e2e runs (which create real
  orders with a real-looking `555000000`) from texting a stranger: a number
  outside the list is logged as rehearsed, never as a failure. `SMS_DAILY_CAP`
  is counted in `smsUsage/{day}` inside a transaction, on Tbilisi time, and it
  is charged before the send rather than after: a ceiling that protects a
  balance from a runaway loop has to be slightly strict, not slightly lenient.
  The allowlist is a manual guard, not a barrier in the code, so the rule that
  governs it is worth stating plainly: **it may be emptied only once
  `PAYMENT_TEST_MODE` is `false`.** Until the real bank is wired, the mock page
  at `/checkout/pay/[id]` confirms a payment with no card, so "a real payment
  gates the buyer's SMS" is not yet true, and the allowlist is the only thing
  standing between a loop of test orders and a stranger's phone.
- **A paid message must be sent once per thing that happened, not once per
  time the row changed.** Two holes had to be closed before the channel could
  be trusted, and both are about counting. A cart splits across shops
  (`subOrders`), each parcel ships on its own, so one order produces one
  shipment SMS *per shop*: without the shop name those messages were
  byte-for-byte identical and carried the same order number, which reads as a
  broken system and costs three times. The name goes through `shopTag()`,
  truncated at a word boundary to 16 characters so the total cannot reach 71,
  and it is joined with a colon rather than a case ending, because `-მა`
  mangles a Georgian name ending in a vowel (`პატარა სამყარო-მა`) and means
  nothing after a Latin one. And `asAdmin` deliberately bypasses the one-step
  transition rule, so an admin correcting a mistake could walk delivered →
  shipped → delivered and re-send the same SMS each time; `shippedAt` is
  written once, exactly like `deliveredAt` beside it, and gates **only** the
  SMS. The in-app notification, the email and the push still fire on every
  status change, because they are free and they are the status history.
  Cancellation carries the shop name for the same reason and needs it more
  often: a buyer cancelling a whole order makes the admin close each shop's
  sub-order in turn, so a three-shop order is three messages by design. It
  needs no `shippedAt` twin, because the transaction already refuses a
  sub-order that is `cancelled`. It also drops the word `შეკვეთა` after the
  shop name, and that is what buys the headroom: `#` plus the tag already
  reads as an order once a shop name precedes it.
- **A booking is the one paid message with no payment in front of it, so its
  ceiling sits on the vendor's phone, not on the requester.** Every other SMS
  is gated by a card: a bot would have to pay 150 GEL to make one fire. A
  booking costs nothing to trigger, and anonymous sign-in is deliberately
  enabled here (`startGuestSession`, guest checkout depends on it), so an
  account is free too: a per-requester limit is defeated by making a new
  account for every request. `DAILY_BOOKING_SMS` therefore caps how many
  booking texts **one vendor** receives in a day, counted in
  `bookingSmsQuota/{vendorId}`, and past it the booking still arrives by
  in-app, email and push. `DAILY_BOOKINGS` in `bookingLimits/{uid}` sits
  beside it and catches the honest case instead: a double-clicked submit, a
  resent form. Do not mistake the second for protection. `SMS_DAILY_CAP` is
  not a substitute for either, because it buys safety with the orders: by the
  time the global cap trips, the day's budget is gone and a real order's SMS
  comes back `capped`. Both counters are charged in one transaction before the
  booking is written, and both are rejected in `firestore.rules` for the same
  reason `contactViews` is: a client-writable ceiling is one `delete` away
  from not existing.
- **Whether an SMS goes out is decided in plain `.mjs`, not in the server
  module.** `src/lib/sms/wire.mjs` holds the number format, the sender rule,
  the length rule and `plan()`, which answers off / blocked / rehearsed / dry /
  send; `src/lib/server/sms.ts` only reads the environment, charges the daily
  counter and makes the request. Same reason the push protocol and the blog
  sanitizer are `.mjs`: a server module imports `server-only`, so a Node script
  can never reach it, and the worst bug on a paid channel is the one that
  breaks nothing (one typo in `SMS_MODE` and a rehearsal quietly becomes a real
  send). `sms-check.mjs` runs the real `plan()` with no network and no build.
  Two traps are baked into the number rule: a Georgian landline
  (`995 32 2...`) passes every length check and receives nothing, so the `5`
  prefix is tested explicitly, and a mistyped local number must not be reported
  as a foreign one, so the two are separated by whether the person typed a
  country code at all.
- **Push is opt-in per device, and a dead subscription must be deleted.** The
  browser cancels a subscription when the permission is revoked or the app is
  removed, and nobody tells us: the only signal is a 404 or 410 at send time,
  so `notify()` drops the record right there. Subscriptions live in
  `users/{uid}/pushSubscriptions`, closed to the client in `firestore.rules`,
  and not as a field on the user document: that document is client-writable by
  its owner and is streamed to the browser by `AuthContext`, so keys would both
  leak into a hot path and be erasable by a careless profile save. The protocol
  itself (RFC 8291 encryption, RFC 8292 VAPID) is hand-written in
  `src/lib/push-protocol.mjs` with Node's own crypto, for the same reason
  Resend was picked over an SDK, and it is plain `.mjs` so `push-check.mjs`
  tests the real code against the standard's published vectors rather than a
  copy of it.
- **AI crawlers are refused at the door, in `src/proxy.ts`, before any read.**
  On 4 Oct 2026 Meta's `meta-externalagent` walked the site from 14:33 without
  pause and ignored the blanket `Disallow: /` in `robots.txt`. It renders pages
  in a real Chrome, so Next.js prefetched every link on screen inside its
  browser (10 to 20 requests a second), and every fresh filter combination
  (`brand=Barbie,Fisher-Price`) missed the cache and read hundreds of
  documents. That came to 80,000 reads in one day and exhausted the Spark
  quota. It was found only through Cloud Monitoring (`RunQuery` per minute,
  with no matching rules evaluations, so the reads were server-side) and the
  Vercel request log, where the User-Agent was visible; the hourly Firebase
  graph and query insights, sorted by latency, both hid it. The weight of the
  fix sits in the `matcher`, not in the function: a `has` condition on
  `user-agent` means the proxy runs **only** for listed bots, so ordinary
  visitors never invoke it. That is why the list appears twice: `config` must
  be static, so it cannot read a variable. `facebookexternalhit` (link
  previews), Googlebot and Bingbot are deliberately absent, and `robots.txt`
  stays readable to everyone. **Only bulk crawlers are on the list, never an
  assistant.** A parent often hands the link to ChatGPT, Claude, Perplexity
  or Meta AI right before buying, and AI search shows products in its answers
  (`ChatGPT-User`, `OAI-SearchBot`, `Claude-User`, `Claude-SearchBot`,
  `Perplexity-User`, `PerplexityBot`, `meta-externalfetcher`). Those fetch one
  page per question and must get through. That is also why Vercel Firewall's
  managed "AI Bots: Deny" was switched off again: it cannot tell the two kinds
  apart.
- **Never read a whole collection to render a page.** Firestore bills documents
  read, not queries. Filtering must happen in the query (`where` + `limit` +
  `offset`), counts must use `count()` aggregation (one aggregation bills as one
  read per 1000 matched documents), and anything left to JavaScript must be
  capped. A single home page once cost 339 document reads and burned the daily
  free quota at 109 products; that mistake is what `src/lib/server/catalog.ts`
  is now shaped to prevent.
- **A read that every visitor shares must be cached, not repeated.** Everyone
  sees the same home page and the same unfiltered catalog, so paying Firestore
  once per visitor for identical data is pure waste. The home page is
  prerendered with `export const revalidate` (ISR), and catalog reads go
  through the `cached()` helper in `src/lib/server/catalog.ts`, which wraps
  `unstable_cache` and is therefore shared across serverless instances rather
  than living in one process's memory. `use cache` is the newer API but it
  requires `cacheComponents: true`, which turns on PPR app-wide and makes
  uncached data outside `<Suspense>` a build error; that migration has not
  been done. Two lifetimes, both in that file: `LIST_SECONDS` for what the
  parent sees, `FACET_SECONDS` for the scaffolding around it. Search results
  are deliberately not cached: the key space is unbounded and search is
  already the cheapest query. Cache keys must name every input that changes
  the answer, because `unstable_cache` does not see closed-over variables, and
  cached values must survive JSON, so a `Map` is cached as entries and rebuilt
  outside.
- **The lifetime protects the cost, `refreshCatalog()` protects the truth.**
  Five minutes is a fine answer for data that ages on its own and a bad one for
  something that just happened, so anything that changes what the catalog shows
  calls `refreshCatalog()` (`src/lib/server/cache.ts`) right after the write:
  moderation both ways, vendor suspend and restore, and an edit to an already
  approved listing. A sale deliberately does not, because invalidating on every
  order means no cache at all, and a sold out item lingering for five minutes is
  the cheaper mistake: the cart and the checkout read stock from the database
  anyway. It passes `{ expire: 0 }` and not `"max"`, because `"max"` serves the
  stale answer once more while it refetches, and that one visitor is usually the
  admin who just pressed approve. `updateTag` is the newer API for this and it
  is Server Actions only, so it does not apply here.
- **Firestore only filters fields that physically exist on the document.**
  Computed values are denormalized on write in `src/lib/server/products.ts`:
  `parentCategoryId` (so filtering a section is one equality, not an `in`),
  `effectivePrice` (`salePrice ?? price`, so price ranges and price sorting are
  native), `inStock` (`stock > 0` as a boolean, so it does not collide with
  the price range filter), and `searchTokens` (word prefixes of name, brand,
  category and tags, so text search is an indexed query instead of a scan).
  Never compute these anywhere else.
- **Firestore has no text search.** `searchTokens` is what replaces it. The rule
  lives in `src/lib/search-tokens.mjs`, deliberately plain JavaScript so that
  the app and the Node scripts share one implementation. Search reads only the
  documents it matches; the old approach read the newest 400 and compared in
  JavaScript, which cost ~290 reads per keystroke and silently stopped finding
  older products past that window. Only one `array-contains`/`array-contains-any`
  clause is allowed per query, so during a search the age, gender and stock
  filters move to the capped in-memory pass.
- **Georgian is inflected, and that is handled on the query side only.** A parent
  types "ბოტასები" while the catalog says "ბოტასი", and a prefix never bridges
  that. `stemWord` cuts a known case ending off the typed word, and the query
  asks for both forms at once (`array-contains-any [stem, typed]`): the stem
  covers inflection, the typed form covers category and tag tokens, which are
  stored whole rather than as prefixes. A stem is itself a prefix of the word,
  so it matches tokens that are already written, which is why this needed no
  backfill and no new index. Do not fix inflection by writing more tokens per
  product: that inflates every document to solve a problem the query side
  solves for free. Syncope (ფანქარი → ფანქრები) is knowingly not covered.
- **Synonyms are query-side too, for the same reason.** A vendor writes "ეტლი"
  and a parent types "კოლიასკა"; in Georgian the Russian loanword is often the
  live word. `src/lib/search-synonyms.mjs` holds the groups as plain data, and
  `search-tokens.mjs` builds the index because the lookup needs `stemWord`
  (a parent types "კოლიასკები", not "კოლიასკა"), and having the data file call
  back into the token file would make the two modules circular. Adding a pair
  needs no backfill, no index and no migration, and it works in both directions,
  which writing synonyms into `searchTokens` would not: that only finds the
  product whose tokens were written, never the one named the other way. A word
  must appear in exactly one group or the second group is silently lost, and
  groups are single words only, since expansion happens word by word.
  `search-synonyms-check.mjs` enforces both.
- **A collection group query needs its own rule at the root.** Firestore only
  applies rules written as `match /{path=**}/subOrders/{id}` to collection group
  queries; a `subOrders` block nested inside `match /orders/{orderId}` is a
  different path as far as the query is concerned, and the query is denied even
  though reading the same document one at a time succeeds. The query must also
  carry the filter its rule depends on (`where vendorId == uid`), because
  Firestore has to prove from the query alone that every result belongs to the
  caller. Both halves are covered by `rules-order-check.mjs`, which found this
  the only way it can be found: with a real vendor token against the live rules.
- **`contentHtml` is the only string in the project that becomes markup, and it
  is filtered on the way in.** The blog is the one place where something read
  from Firestore is handed to `dangerouslySetInnerHTML`; everything else goes
  through React, which escapes it. `sanitizeHtml`
  (`src/lib/html-sanitize.mjs`) runs in `src/lib/server/blog.ts` before the
  write, so the database only ever holds the fourteen tags the editor can
  produce. Filtering on read was the tempting alternative and it is the wrong
  one: one forgotten page, one new component, or one API that returns the same
  field walks around the barrier, whereas there is exactly one way in. That is
  also why `firestore.rules` closes `blogPosts` to client writes **including
  the admin's**: rules cannot inspect tags, so an open write is an open
  bypass. The filter is plain `.mjs` for the same reason the push protocol is,
  and `blog-sanitize-check.mjs` runs the OWASP and DOMPurify evasion vectors
  against the real file. It found two holes worth remembering: `indexOf(">")`
  ends a tag early when a quoted attribute contains `>`, and a bare `<` in
  prose swallowed the next real tag. Both were parser disagreements with the
  browser, which is where sanitizers usually fail.
- **On the community board the phone number is a field that must never reach a
  response.** `contactPhone` sits on `communityPosts`, and `firestore.rules`
  cannot split a read into fields: `allow read: if true` would have meant the
  whole list of numbers is one request away, and revealing it on click would be
  decoration rather than protection. So that collection is closed to the client
  for **reads as well as writes**, every page is rendered on the server,
  `toPublic()` in `src/lib/server/community.ts` strips the field, and the number
  is issued separately by `/api/community/contact` to a signed-in account with a
  real `users/{uid}` document (a guest token is as cheap as nothing to a bot).
  Sign-in alone was not enough and that gap is worth remembering: post ids sit
  in the public list's HTML, so one real account could walk the board and take
  every number in minutes, and the three-post limit does nothing about it
  because it bounds writing, not reading. Hence `DAILY_CONTACT_VIEWS` per
  account per day, counted in `contactViews/{uid}` inside a transaction on the
  same path that issues the number. Re-opening a post already seen is free, and
  the author's own post is free, or the ceiling would punish the people it is
  meant to serve. That counter is its own collection and not a field on
  `users/{uid}` for the same reason the push subscriptions are: that document
  is client-writable by its owner, so the ceiling would be one `delete` away.
  The same rule closed a second hole the old placeholder rule had: the author's
  unrestricted `update` let them flip `isHidden` back after an admin hid the
  post, so moderation was an illusion.
- **The board is post-moderated, and the notification is what makes that safe.**
  Waiting for approval kills a giveaway board: a parent gives the thing away
  today, not tomorrow. So a post appears immediately and the only thing standing
  between an unread stranger's text and the site is `community.posted` reaching
  the admin. Never remove that notification to reduce noise; if volume ever
  becomes a problem, filter channels inside `notify()`, which is where every such
  decision already lives. The three-active-post limit bounds volume, not
  commercial framing: three ads still fit inside it.
- **The board carries a third kind, `looking`, and it is the cold-start fix.**
  The annex names barter and giveaway, both of which are supply: their
  precondition is that the parent already holds the thing. A new board's only
  real problem is that it is empty, and supply is the expensive side to seed,
  because posting a giveaway costs an item, a photo and a description. A wanted
  post costs one sentence, so it fills the board and, more importantly, gives
  the parent with a stroller in the hallway a concrete reason to act, which an
  empty "post something" button never does. It is deliberately included in the
  default "all" filter as well as its own chip: hiding it behind a chip nobody
  clicks would remove the only effect it exists for. It has no photo and no
  `wants` (the item does not exist yet), the server strips both rather than the
  form merely hiding them, and it is excluded from the "N items found an owner"
  counter, which counts handovers and not closed posts. Adding a kind means
  touching `KINDS` in `src/lib/community-input.ts` and nothing else: the one
  place that duplicated that list instead of reading it silently rejected the
  new kind while the form happily offered it.
- **A post expires, and that lifetime is the module, not a detail.** A dead
  listing is the one thing that kills these boards: the item is long gone, the
  post still stands, and the fifth parent to write gets no answer. `expiresAt`
  is 30 days from `bumpedAt`, the nightly sweep in `sweepCommunityPosts()` closes
  what ran out and reminds the author three days earlier, and `remindedAt` stops
  that reminder from firing on three consecutive nights. Renewing clears it, or
  the second cycle would pass in silence. `status` (author and time) and
  `isHidden` (admin) are deliberately two axes: merged into one, the author
  reopens what the admin hid.
- **A shop has a public storefront at `/shops/{slug}`, and that slug is frozen
  at approval.** Nothing in the annex asks for this page, and it was still
  missing something the platform needs: a vendor had no link of their own. Their
  items scatter through the catalog, the shop never appears as a whole, so the
  vendor cannot bring their own audience, which is exactly what section 4 of the
  annex asks them to do. The URL cannot use `vendors/{id}` because that id is
  the owner's auth uid: not readable, not shareable, and not something to
  publish. `slug` is written from `businessName` at application time and
  recomputed once more at approval, then `slugLockedAt` freezes it forever, even
  when the vendor later fixes the name. Same lesson as the blog, one step
  earlier: before approval nobody has seen the shop, after it the link is in an
  Instagram bio. `node backfill-vendor-slugs.mjs` fills older vendors and reads
  the transliteration table out of `src/lib/slug.ts` rather than copying it, so
  the backfill cannot drift from what the app writes.
- **An article's URL is frozen once it is published.** `updateBlogPost` only
  recomputes the slug while `publishedAt` is null. Editing a title is common,
  and changing a live URL sends every external link and every indexed result to
  a 404, which is precisely what the blog exists to earn. Drafts have no
  audience, so their slug follows the title freely. `publishedAt` is separate
  from `createdAt` because the list is ordered by it: a piece started in
  January and published in March belongs at the top, not in January.
- **A new query needs a new composite index.** Add it to
  `firestore.indexes.json` and deploy with
  `firebase deploy --only firestore:indexes`. Without the index the query throws
  at runtime, and the error message contains a link that creates it.
- Firestore expands a query into disjunctions and caps the product at 30, so
  `array-contains-any` on `ageGroups` (up to 6) times `gender in` (2) is safe,
  but adding brands can overflow. `buildQuery` measures that budget and falls
  back to filtering in memory over a capped window.
- `firestore.rules` is the real access control. UI role checks are convenience
  only. After changing rules, publish them in the Firebase console.
- Files under `src/lib/server/` import `server-only` and must never be imported
  from a client component.
- Monetization values (commission, delivery fee, subscription price) live in the
  `settings/platform` document and are editable from `/admin/settings`. Never
  hardcode them.
- Slugs are Latin transliterations (`src/lib/slug.ts`). Georgian characters in a
  URL break routing and look broken when shared.
- `CldImage` is a client component. Server pages must use `@/components/CloudImage`.

## What was actually agreed

`docs/xelshekruleba.md` is the service contract and `docs/teqnikuri-shetavazeba.md`
is its annex, the technical and commercial proposal. Together they define what
"finished" means, and the annex is the one that lists the features. Read them
before promising work or calling a stage complete: the community board and the
FAQ chatbot from the agreed MVP are both built (the chatbot is a guided FAQ
without AI and links out to Messenger rather than running a bot), card payments
mentioned under TBC merchant are no longer blocked and have been live through
Bank of Georgia since 4 Oct 2026, and a good deal of what exists (server-side
money, the notification chain, Georgian search) was never in the document at
all. The deadline in the contract is the end of
September 2026 and the deliverable transfers to the client on full payment,
which is why third-party licences matter: clause 4.3 says nothing bundled may
limit that transfer. Every runtime dependency is MIT today, Tiptap and its
`prosemirror-*` tree included; check a new one before adding it, and keep away
from anything that needs a licence key at runtime.

## Verifying

Run `npm run build` after any change: it type-checks the whole project.
For money-related changes, write a throwaway end-to-end script that exercises the
real API, asserts the balances, and cleans up the test data afterwards.

`node contrast-check.mjs` guards the palette. It needs no server and no build:
it reads `globals.css` and measures. Run it after touching a colour token, since
a build type-checks classes but cannot see that a tint went too pale to read.

Besides AA it asserts three things a single ratio would miss: that every
surface meant to read as colour clears the 0.10 saturation floor, that white
cards still separate from the page ground without glaring against it, and that
the one hand-copied `--page` value in `manifest.ts` has not drifted. It used to
assert a fourth, that the page tone darkened no grey against the old
`#f8fafc`. That check was retired on purpose: it passed the invisible
background, because measuring only contrast always scores the palest option
highest.

`node --env-file=.env.local e2e-guest-gate.mjs` guards the guest barrier, and
it needs a build and a server on port 3100. Half of it asserts that an
anonymous session is refused where identity matters (vendor application,
board post, contact number) and that no `vendors/{uid}` is written on the way
out. **The other half matters just as much and is easy to forget: it asserts
that a guest is still allowed to order and to book.** A barrier tightened one
route too far would silently kill guest checkout, and a test that only checks
the locked doors would call that a pass. It ends by proving a real account
still gets through, because "everything is refused" is not the goal.

`node --env-file=.env.local e2e-reset.mjs` guards the password reset, and it
needs a build and a server on port 3100 because half of what it checks is the
route and not the library. It proves the one assumption the whole design rests
on: that an `oobCode` lifted out of Firebase's link still verifies, still sets
the password, and still dies after one use when it is spent on **our** page
instead of Firebase's. It also pins down four things a build cannot see: that an
unknown address and a known one answer identically, that the per-address
ceiling stops at five rather than counting past it, that an unknown address
does not spend the send budget, and that issuing a second link kills the
first, which is the measurement the disappearing form on `/forgot-password`
rests on. Two of its assertions exist to catch a regression in Firebase
rather than in us: that a password change revokes other sessions, and that
`confirmPasswordReset` strips `google.com`. The day the second one stops
being true, the special-casing above can go. It creates real users and real
counter documents and deletes both afterwards. Note that `sendEmail` refuses
`@example.com` by design, so a test account never costs a real send; that the
ceiling tests deliberately use addresses that do not exist, since request
ceilings are charged before the lookup; and that each run invents its own IP,
because a fixed one would meet the previous run's counter.

`node sms-check.mjs` guards the SMS channel and needs neither a server nor a
build: it runs the real number normaliser, measures all seven message texts in
UTF-16 units against the 70 unit ceiling, and drives the real `plan()` through
every mode, the allowlist, the sender rule and the daily cap parser. Run it
after touching a text or a gate, since a build type-checks a template literal
but cannot see that one added word doubled the price of every order
confirmation. It also measures the worst case rather than a typical one: the
shop name is fed at exactly `SHOP_LIMIT` in the widest glyphs available, so the
70 unit headroom it reports is real and not lucky. A real send is possible and
never automatic: `node --env-file=.env.local sms-check.mjs live 555123456`
spends real money on one real phone.

Two things about that live send are worth knowing before it is used again.
Windows Node aborts with a libuv assertion when `process.exit()` runs after a
`fetch`, so the script sets `process.exitCode` instead; without that it
returned 127 with every assertion passing, which is the exact failure mode this
project keeps warning about. And the same trap has a second form: `npm run dev`
survives the shell that started it, so a stale server on port 3000 will happily
answer an e2e run against yesterday's code. Kill it by process, not by closing
the terminal:
`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*next*dev*' }`.

`node bog-check.mjs` guards the bank integration with no server, build or
network. It runs the real `bog-wire.mjs`: that the pasted BOG public key is a
real RSA-2048 key, that a signature over the raw body passes while a changed
character, a changed amount, a re-serialised copy of the same JSON, a missing
signature or garbage all fail, that only `completed` and `rejected` ever touch
an order, that the basket sums in tetri and refuses a total that does not
match, and that `BOG_TTL_MINUTES` stays below `ORDER_TTL_MS`, read from the
source file rather than copied. Signatures are tested with a locally
generated key pair, because the bank's private key is not ours; that proves
the mechanism, and only a real payment proves the bank's key. Its first
version had a fixture that was already compact JSON, so "re-serialised fails"
passed for the wrong reason; the fixture now asserts it actually changes when
re-serialised. A mutation that makes `verifyCallback` always return `true` is
caught by nine assertions. `node --env-file=.env.local bog-check.mjs live`
takes a real token and opens one 1 GEL order at the bank **without paying
it**: it proves the keys work and that the bank accepts our basket, and the
order dies on its own after 15 minutes. The same run asks the bank to
refund that unpaid order and asserts a refusal that is neither 401 nor 404,
which proves the refund address and auth without moving money; offline it
asserts that the refund key is stable per order and shop and that
`planRefund` stops every case listed above. Only a real refund of a real
payment proves the rest, and one already did: on the live two-shop order of
20 Oct 2026 the second refund failed because, after a partial refund, the
bank's `transfer_amount` is already the **net** amount left (request 0.15,
transfer 0.05, refund 0.1), and the old `transfer - refund` subtracted the
refund twice. "What is left" is now the smaller of `transfer` and
`request - refund`, correct under either reading, and that exact receipt is
a fixture: every fixture before it assumed the opposite, which is why none
of them could fail.

Anything that only exists in a browser needs a browser, and `npm run build` will
never catch it. `pwa-check.mjs`, `push-check.mjs`, `blog-editor-check.mjs`,
`marquee-check.mjs` and `layout-check.mjs` drive real Chrome over the DevTools
protocol; all five start and stop their own server, so they need a build first
and a free port 3100.

`layout-check.mjs` asserts one thing across every main page: nothing scrolls
sideways. Ten widths from 360 to 1440, both signed out and signed in through a
real login, with the throwaway account deleted afterwards. Three traps are
baked into it. **The scrollbar takes 15 pixels**, so an overflow measured
against `window.innerWidth` reads smaller than it is, and
`documentElement.clientWidth` is the only honest budget: the header bug was
recorded as 35px when it was really 57px. **Signed in is a separate layout**,
not a variation on one, because the two states put different elements in the
same row and never appear together: fixing the signed-out header left a 52px
overflow standing for everyone who was logged in. And **the list of culprits
has to be trustworthy**, so anything inside an `overflow-x` container is
filtered out; the marquee and the catalog chip rows are deliberately wider than
the screen and the first version printed them at +3780px, burying the real
cause. Widths are swept by resizing rather than reloading, which is what makes
it fast enough to run often; a component that reads its width once at mount
would need `--reload`.

`marquee-check.mjs` measures what a ratio and a type cannot: that the strip
moves, that it stops under the cursor and under a real Tab press, that a
moving pill can actually be clicked and goes where it says, that it keeps
moving after that click (pausing on `:focus-within` froze it for good, since
a mouse click leaves focus behind), that `prefers-reduced-motion` removes the
motion rather than speeding it up, that a pasted `https://all4kids.ge/...`
is stored as an internal path while a foreign domain is refused, that the
legacy `string[]` shape still renders, and that an empty list renders nothing
at all. Four traps in it cost a false failure each.

Chrome caches the ISR HTML, so the second visit to the same URL shows the
answer from before the write and the blame lands on the component: turn the
browser cache off (`Network.setCacheDisabled`). `globals.css` sets
`scroll-behavior: smooth`, so a plain `scrollIntoView` is still animating when
the coordinates are read and the synthetic mouse lands somewhere else; scroll
with `behavior: "instant"`, then assert `elementFromPoint` actually hits the
target before trusting a hover result. Never tie an assertion to where one
particular item sits inside a running animation: the first click test looked
for one specific href and failed because the only candidate stood six pixels
from the edge, so take whichever item is fully inside the band and assert it
navigates to its own href. And headless Chrome does not scroll a focused
element into view on a synthesized Tab (measured: `scrollY` stayed at 2974
while the hero's own chips held focus), so "is the focused thing on screen"
measures the emulator, not the page; assert it is a laid-out element inside
its container instead.

`blog-editor-check.mjs` is the only check that signs a real user in through the
UI, and three things it learned are worth reusing. React 19 no longer exposes
`__reactProps$` on DOM nodes, so there is no hydration signal to wait for: the
answer is to repeat the action until it takes and fail loudly when it never
does, because a form submitted before hydration performs a native GET and
leaves a page that looks fine and does nothing. `document.querySelector("form")`
finds the header's search bar, not the form on screen, so reach the form through
a field inside it. And `Input` omits `type` unless it is passed, so
`input[type=text]` matches nothing. Two lessons are baked into them and worth keeping in
mind when writing the next one: a check that cannot tell "the thing failed" from
"my harness failed" is worse than no check (the offline test passed for three
rounds against a server that was never actually stopped, and against a stale
Chrome left on the debug port), and where a real dependency cannot be reached
from a test machine, test against the standard's published vectors instead of
faking the dependency.
