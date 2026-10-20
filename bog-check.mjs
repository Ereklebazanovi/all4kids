/* ==========================================================================
   საქართველოს ბანკის ინტეგრაციის შემოწმება.

   გაშვება:
     node bog-check.mjs                              ქსელის გარეშე
     node --env-file=.env.local bog-check.mjs live   ნამდვილი ბანკი

   ქსელის გარეშე ამოწმებს ნამდვილ `src/lib/bog-wire.mjs`-ს და არა მის
   ასლს: ხელმოწერას, სტატუსების თარგმანს, თანხის შედარებას, კალათის ჯამსა
   და callback-ის მისამართს. ბილდი და სერვერი არ სჭირდება.

   ხელმოწერა ჩვენი საკუთარი გასაღებების წყვილით მოწმდება, რადგან ბანკის
   პირადი გასაღები არ გვაქვს. ეს ამტკიცებს მექანიზმს (SHA256withRSA,
   base64, ნედლი ტექსტი) და იმას, რომ ყალბი, შეცვლილი ან ხელახლა
   აწყობილი ტექსტი უარს იღებს. ბანკის ნამდვილი ხელმოწერა მხოლოდ ნამდვილ
   გადახდაზე მოწმდება.

   `live` რეჟიმი ბანკში ერთ 1 ლარიან შეკვეთას ხსნის და **არ იხდის**:
   ამტკიცებს, რომ გასაღებები მუშაობს და ბანკი ჩვენს კალათას იღებს.
   გახსნილი შეკვეთა 15 წუთში თავისით კვდება. ფული არ მოძრაობს.
   ========================================================================== */

import { generateKeyPairSync, createPublicKey, createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  BOG_PUBLIC_KEY,
  BOG_TTL_MINUTES,
  amountMatches,
  buildOrderRequest,
  outcomeOf,
  planRefund,
  publicOrigin,
  refundIdempotencyKey,
  verifyCallback,
} from "./src/lib/bog-wire.mjs";

let passed = 0;
let failed = 0;

function check(label, ok, detail = "") {
  if (ok) {
    console.log(`  ok   ${label}`);
    passed += 1;
  } else {
    console.log(`  FAIL ${label}`);
    if (detail) console.log(`       ${detail}`);
    failed += 1;
  }
}

function throws(fn) {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

/* ---------- ბანკის გასაღები ---------- */

console.log("\nბანკის საჯარო გასაღები");
{
  const key = createPublicKey(BOG_PUBLIC_KEY);
  check("იკითხება როგორც RSA", key.asymmetricKeyType === "rsa", key.asymmetricKeyType);
  check(
    "2048 ბიტია",
    key.asymmetricKeyDetails?.modulusLength === 2048,
    String(key.asymmetricKeyDetails?.modulusLength)
  );
}

/* ---------- ხელმოწერა ---------- */

console.log("\nხელმოწერა (საკუთარი წყვილით)");
{
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const ourPublic = publicKey.export({ type: "spki", format: "pem" }).toString();

  /* ბანკის ფორმის ტექსტი, ჰარებით და რიცხვით `100.50`: ხელახლა აწყობა
     სწორედ ამ ორს ცვლის (ჰარები ქრება, `100.50` ხდება `100.5`).
     პირველ ვერსიაში ტექსტი უკვე კომპაქტური იყო და ხელახლა აწყობა იმავე
     ბაიტებს იძლეოდა, ანუ შემოწმება იმას ვერ ამოწმებდა, რასაც ამბობდა. */
  const raw =
    '{ "event": "order_payment", "zoned_request_time": "2026-10-03T10:00:00.000000Z",\n' +
    '  "body": { "order_id": "a767", "external_order_id": "ord1",\n' +
    '    "order_status": { "key": "completed" },\n' +
    '    "purchase_units": { "request_amount": "100.50", "transfer_amount": 100.50, "currency_code": "GEL" } } }';
  if (JSON.stringify(JSON.parse(raw)) === raw) {
    throw new Error("სატესტო ტექსტი ხელახლა აწყობისას არ იცვლება, შემოწმება უაზროა");
  }

  const sign = (text) => {
    const signer = createSign("SHA256");
    signer.update(text, "utf8");
    signer.end();
    return signer.sign(privateKey, "base64");
  };
  const signature = sign(raw);

  check("ნამდვილი ხელმოწერა გადის", verifyCallback(raw, signature, ourPublic) === true);
  check(
    "ერთი შეცვლილი სიმბოლო ჩავარდა",
    verifyCallback(raw.replace('"completed"', '"completes"'), signature, ourPublic) === false
  );
  check(
    "თანხის შეცვლა ჩავარდა",
    verifyCallback(raw.replace("100.50", "900.50"), signature, ourPublic) === false
  );
  /* ეს არის მიზეზი, რის გამოც ხელმოწერა `JSON.parse`-მდე მოწმდება */
  check(
    "იგივე JSON ხელახლა აწყობილი ჩავარდა",
    verifyCallback(JSON.stringify(JSON.parse(raw)), signature, ourPublic) === false
  );
  check(
    "ჩვენი ხელმოწერა ბანკის გასაღებით ჩავარდა",
    verifyCallback(raw, signature) === false
  );
  check("ხელმოწერის გარეშე ჩავარდა", verifyCallback(raw, null, ourPublic) === false);
  check("ცარიელი ხელმოწერა ჩავარდა", verifyCallback(raw, "  ", ourPublic) === false);
  check("ცარიელი ტექსტი ჩავარდა", verifyCallback("", signature, ourPublic) === false);
  check(
    "ნაგავი ხელმოწერის ნაცვლად ჩავარდა და არ ისროლა",
    verifyCallback(raw, "%%%not-base64%%%", ourPublic) === false
  );
  check(
    "დაზიანებული გასაღები ჩავარდა და არ ისროლა",
    verifyCallback(raw, signature, "-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----") ===
      false
  );
  check(
    "სათაურის ბოლო ჰარი არაფერს ცვლის",
    verifyCallback(raw, ` ${signature}\n`, ourPublic) === true
  );
}

/* ---------- სტატუსები ---------- */

console.log("\nსტატუსების თარგმანი");
{
  check("completed → paid", outcomeOf("completed") === "paid");
  check("rejected → failed", outcomeOf("rejected") === "failed");
  /* შუალედური სტატუსი შეკვეთას არ უნდა ეხებოდეს: `failed` მარაგს
     დააბრუნებდა, სანამ ფული ჯერ კიდევ მოძრაობს. */
  for (const key of [
    "created",
    "processing",
    "refund_requested",
    "refunded",
    "refunded_partially",
    "auth_requested",
    "blocked",
    "partial_completed",
    "COMPLETED",
    "",
    undefined,
    null,
  ]) {
    check(`${JSON.stringify(key)} → არაფერი`, outcomeOf(key) === null);
  }
}

/* ---------- თანხა ---------- */

console.log("\nთანხის შედარება");
{
  check('"100.5" = 100.5', amountMatches("100.5", 100.5));
  check('"100.50" = 100.5', amountMatches("100.50", 100.5));
  check("100.5 = 100.5 (რიცხვი)", amountMatches(100.5, 100.5));
  check('"100.51" ≠ 100.5', !amountMatches("100.51", 100.5));
  check('"0.3" = 0.1 + 0.2', amountMatches("0.3", 0.1 + 0.2));
  check('"abc" ≠ 1', !amountMatches("abc", 1));
  check("undefined ≠ 1", !amountMatches(undefined, 1));
}

/* ---------- კალათა ---------- */

console.log("\nბანკის შეკვეთის სხეული");
{
  const subOrders = [
    {
      deliveryFee: 5,
      items: [
        { productId: "p1", name: "სათამაშო", price: 19.9, quantity: 3 },
        { productId: "p2", name: "x".repeat(250), price: 0.1, quantity: 1 },
      ],
    },
    {
      deliveryFee: 0,
      items: [{ productId: "p3", name: "წიგნი", price: 12.35, quantity: 2 }],
    },
  ];
  // 59.7 + 0.1 + 5 + 24.7 = 89.5, მცურავ რიცხვებში ეს 89.50000000000001-ია
  const total = 19.9 * 3 + 0.1 + 5 + 12.35 * 2;

  const body = buildOrderRequest({
    orderId: "ord1",
    totalAmount: total,
    subOrders,
    callbackUrl: "https://all4kids.ge/api/payments/bog/callback",
    successUrl: "https://all4kids.ge/checkout/success/ord1",
    failUrl: "https://all4kids.ge/checkout/success/ord1",
  });

  check("ჯამი ზუსტად 89.5", body.purchase_units.total_amount === 89.5, String(body.purchase_units.total_amount));
  check("ვალუტა GEL", body.purchase_units.currency === "GEL");
  check("მიტანა 5", body.purchase_units.delivery?.amount === 5);
  check("კალათაში სამი ნივთი", body.purchase_units.basket.length === 3);
  check(
    "ერთეულის ფასი ორ ათწილადზე",
    body.purchase_units.basket[0].unit_price === 19.9
  );
  check(
    "ნივთები პლუს მიტანა = ჯამი",
    Math.round(
      body.purchase_units.basket.reduce((s, b) => s + b.unit_price * 100 * b.quantity, 0) +
        body.purchase_units.delivery.amount * 100
    ) === 8950
  );
  check("გრძელი სახელი 100 სიმბოლომდე იჭრება", body.purchase_units.basket[1].description.length === 100);
  check("external_order_id ჩვენი id-ა", body.external_order_id === "ord1");
  check("ჩამოჭრა ავტომატურია", body.capture === "automatic");
  check("ttl ბანკისთვის გადაეცემა", body.ttl === BOG_TTL_MINUTES);
  check("callback ცალკეა დაბრუნების ბმულისგან", body.callback_url.endsWith("/api/payments/bog/callback"));

  check(
    "ჯამის შეუსაბამობა ბანკამდე ჩავარდა",
    throws(() =>
      buildOrderRequest({
        orderId: "ord1",
        totalAmount: total + 0.01,
        subOrders,
        callbackUrl: "x",
        successUrl: "x",
        failUrl: "x",
      })
    )
  );
  check(
    "ცარიელი შეკვეთა ბანკამდე ჩავარდა",
    throws(() =>
      buildOrderRequest({
        orderId: "ord1",
        totalAmount: 0,
        subOrders: [],
        callbackUrl: "x",
        successUrl: "x",
        failUrl: "x",
      })
    )
  );

  const noDelivery = buildOrderRequest({
    orderId: "ord2",
    totalAmount: 24.7,
    subOrders: [subOrders[1]],
    callbackUrl: "x",
    successUrl: "x",
    failUrl: "x",
  });
  check("უფასო მიტანაზე `delivery` არ იგზავნება", !("delivery" in noDelivery.purchase_units));
}

/* ---------- ვადა ---------- */

console.log("\nვადების თანაფარდობა");
{
  /* `orders.ts` `server-only`-ს იმპორტავს, ანუ სკრიპტი მას ვერ ჩატვირთავს.
     ამიტომ მნიშვნელობა ფაილის ტექსტიდან იკითხება: შემოწმება იმას უნდა
     ზომავდეს, რაც ცოცხლად მიდის, და არა აქ ხელით გადაწერილ ციფრს. */
  const source = readFileSync(new URL("./src/lib/server/orders.ts", import.meta.url), "utf8");
  const match = source.match(/export const ORDER_TTL_MS\s*=\s*([0-9*\s]+);/);
  const ourMs = match ? Function(`return (${match[1]})`)() : NaN;
  check("ORDER_TTL_MS წაიკითხა", Number.isFinite(ourMs), match?.[1] ?? "ვერ მოიძებნა");
  check(
    `ბანკის ვადა (${BOG_TTL_MINUTES} წთ) ჩვენსაზე (${ourMs / 60000} წთ) მოკლეა`,
    BOG_TTL_MINUTES * 60_000 < ourMs
  );
  check("ბანკის ვადა მის დაშვებულ ფარგლებშია (2-1440)", BOG_TTL_MINUTES >= 2 && BOG_TTL_MINUTES <= 1440);
}

/* ---------- callback-ის მისამართი ---------- */

console.log("\ncallback-ის მისამართი");
{
  const site = "https://all4kids.ge";
  check(
    "Vercel-ის HTTPS მისამართი თავისთავად რჩება",
    publicOrigin("https://all4kids-git-x.vercel.app", site) === "https://all4kids-git-x.vercel.app"
  );
  check("ლოკალური http საიტზე გადადის", publicOrigin("http://127.0.0.1:3100", site) === site);
  check("localhost HTTPS-ითაც საიტზე გადადის", publicOrigin("https://localhost:3000", site) === site);
  check("ნაგავი საიტზე გადადის", publicOrigin("not a url", site) === site);
  check("ბოლო დახრილი არ რჩება", publicOrigin("http://127.0.0.1", "https://all4kids.ge/") === site);
}

/* ---------- თანხის დაბრუნება ---------- */

console.log("\nდაბრუნების გასაღები");
{
  const a = refundIdempotencyKey("order-1", "vendor-1");
  check("UUID v4-ის ფორმაა", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a), a);
  /* მთელი მექანიზმი ამაზე დგას: განმეორებით დაჭერა იმავე გასაღებს უნდა
     აგზავნიდეს, თორემ ბანკი მეორედ დააბრუნებს. */
  check("იგივე შეკვეთა და მაღაზია, იგივე გასაღები", refundIdempotencyKey("order-1", "vendor-1") === a);
  check("სხვა მაღაზია, სხვა გასაღები", refundIdempotencyKey("order-1", "vendor-2") !== a);
  check("სხვა შეკვეთა, სხვა გასაღები", refundIdempotencyKey("order-2", "vendor-1") !== a);
  check(
    "ველების გადაბმა ერთმანეთში არ ირევა",
    refundIdempotencyKey("ab", "c") !== refundIdempotencyKey("a", "bc")
  );
}

console.log("\nდაბრუნების გეგმა");
{
  const receipt = (over = {}) => ({
    external_order_id: "order-1",
    order_status: { key: "completed" },
    purchase_units: { transfer_amount: "100.50", refund_amount: "0" },
    payment_detail: { transfer_method: { key: "card" } },
    ...over,
  });
  const plan = (over = {}) =>
    planRefund({ orderId: "order-1", amount: 40.25, orderTotal: 100.5, retry: false, receipt: receipt(), ...over });

  const partial = plan();
  check("ნაწილობრივი ბარათზე გადის", partial.ok && !partial.full);
  check("ნაწილობრივზე თანხა იგზავნება", partial.ok && partial.body.amount === 40.25, JSON.stringify(partial));

  const full = plan({ amount: 100.5 });
  /* სრულზე `amount` არ იგზავნება: ასე ბანკი მას ყველა მეთოდზე იღებს. */
  check("სრულზე `amount` არ იგზავნება", full.ok && full.full && !("amount" in full.body), JSON.stringify(full));
  check(
    "სრული BOG-ის ავტორიზაციითაც გადის",
    plan({ amount: 100.5, receipt: receipt({ payment_detail: { transfer_method: { key: "bog_p2p" } } }) }).ok
  );
  check(
    "ნაწილობრივი BOG-ის ავტორიზაციით უარდება",
    !plan({ receipt: receipt({ payment_detail: { transfer_method: { key: "bog_p2p" } } }) }).ok
  );
  check("ნაწილობრივი უცნობი მეთოდით უარდება", !plan({ receipt: receipt({ payment_detail: undefined }) }).ok);
  check("Apple Pay-ზე ნაწილობრივი გადის", plan({ receipt: receipt({ payment_detail: { transfer_method: { key: "apple_pay" } } }) }).ok);

  check("სხვა შეკვეთის ამონაწერი უარდება", !plan({ receipt: receipt({ external_order_id: "order-2" }) }).ok);
  check("ნულოვანი თანხა უარდება", !plan({ amount: 0 }).ok);
  check("დაუსრულებელი გადახდა უარდება", !plan({ receipt: receipt({ order_status: { key: "created" } }) }).ok);
  check("უკვე სრულად დაბრუნებული უარდება", !plan({ receipt: receipt({ order_status: { key: "refunded" } }) }).ok);
  check(
    "ნაწილობრივ დაბრუნებულზე დანარჩენი გადის",
    plan({
      receipt: receipt({
        order_status: { key: "refunded_partially" },
        purchase_units: { transfer_amount: "100.50", refund_amount: "60.25" },
      }),
    }).ok
  );
  /* ორი მაღაზიის შეკვეთა: ერთი ხელით უკვე დაბრუნდა, მეორე მეტს ითხოვს,
     ვიდრე ბანკში დარჩა. ესაა ორმაგი დაბრუნების ნიშანი და უნდა გაჩერდეს. */
  check(
    "ნაშთზე მეტი უარდება",
    !plan({
      receipt: receipt({
        order_status: { key: "refunded_partially" },
        purchase_units: { transfer_amount: "100.50", refund_amount: "60.26" },
      }),
    }).ok
  );
  check(
    "უცნობი გადახდილი თანხა უარდება",
    !plan({ receipt: receipt({ purchase_units: { refund_amount: "0" } }) }).ok
  );

  /* ბანკის ნამდვილი ქვითარი, ცოცხალი ორ-მაღაზიიანი შეკვეთიდან (20.10.2026),
     ერთი მაღაზიის 0.10-ის დაბრუნების შემდეგ. `transfer_amount` უკვე
     დარჩენილია და არა თავდაპირველი: ზემოთ მოცემული ფიქსტურები პირიქით
     ვარაუდობდნენ, და სწორედ ამიტომ ვერ დაიჭირეს, რომ მეორე დაბრუნება
     ყოველთვის ჩავარდებოდა (-0.05 „დარჩენილი“). ძველ ფორმულაზე ქვემოთ
     პირველი შემოწმება ჩავარდება. */
  const live = (units) =>
    receipt({
      order_status: { key: "refunded_partially" },
      purchase_units: { currency_code: "GEL", ...units },
    });
  const net = live({ request_amount: "0.15", transfer_amount: "0.05", refund_amount: "0.1" });
  const second = plan({ amount: 0.05, orderTotal: 0.15, receipt: net });
  check("ნამდვილი ქვითარი: მეორე მაღაზიის 0.05 გადის", second.ok && second.body.amount === 0.05, JSON.stringify(second));
  const netRefusal = plan({ amount: 0.06, orderTotal: 0.15, receipt: net });
  check("ნამდვილი ქვითარი: 0.06 უარდება", !netRefusal.ok);
  check("უარის ტექსტში დარჩენილი მინუსით არ წერია", !netRefusal.ok && netRefusal.reason.includes("0.05 ლარიღა"), netRefusal.reason);
  /* ბანკი თუ ოდესმე თავდაპირველს დაწერს, წესი იგივე პასუხს უნდა იძლეოდეს. */
  const gross = live({ request_amount: "0.15", transfer_amount: "0.15", refund_amount: "0.1" });
  check("თავდაპირველის წაკითხვითაც 0.05 გადის", plan({ amount: 0.05, orderTotal: 0.15, receipt: gross }).ok);
  check("თავდაპირველის წაკითხვითაც 0.06 უარდება", !plan({ amount: 0.06, orderTotal: 0.15, receipt: gross }).ok);
  const fresh = receipt({ purchase_units: { request_amount: "0.15", transfer_amount: "0.15", refund_amount: "0" } });
  check("დაბრუნებამდე პირველი მაღაზიის 0.10 გადის", plan({ amount: 0.1, orderTotal: 0.15, receipt: fresh }).ok);
  check(
    "`request_amount: null` ნულად არ ითვლება",
    plan({
      amount: 0.1,
      orderTotal: 0.15,
      receipt: receipt({ purchase_units: { request_amount: null, transfer_amount: "0.15", refund_amount: "0" } }),
    }).ok
  );

  /* განმეორებით ცდაზე ბანკი უკვე შეიცვალა: სტატუსი და ნაშთი აღარ მოწმდება,
     სხეული კი პირველი ცდისას იგივე უნდა იყოს. */
  const after = receipt({
    order_status: { key: "refunded" },
    purchase_units: { transfer_amount: "100.50", refund_amount: "100.50" },
  });
  const again = plan({ amount: 100.5, retry: true, receipt: after });
  check("განმეორებით ცდაზე დაბრუნებული სტატუსი არ აჩერებს", again.ok);
  check(
    "განმეორებით ცდაზე სხეული იგივეა",
    again.ok && full.ok && JSON.stringify(again.body) === JSON.stringify(full.body)
  );
  check(
    "განმეორებით ცდაზეც სხვა შეკვეთა უარდება",
    !plan({ retry: true, receipt: receipt({ external_order_id: "order-2" }) }).ok
  );
  const reason = plan({ receipt: receipt({ order_status: { key: "refunded" } }) });
  check("უარის მიზეზი ქართულია და შემდეგ ნაბიჯს ამბობს", !reason.ok && reason.reason.includes("ხელით დავაბრუნე"));
}

/* ---------- ნამდვილი ბანკი ---------- */

if (process.argv.includes("live")) {
  console.log("\nნამდვილი ბანკი (შეკვეთა იხსნება, არ იხდება)");
  const id = process.env.BOG_CLIENT_ID?.trim();
  const secret = process.env.BOG_CLIENT_SECRET?.trim();
  if (!id || !secret) {
    check("BOG_CLIENT_ID და BOG_CLIENT_SECRET დაყენებულია", false, "გაუშვით --env-file=.env.local-ით");
  } else {
    try {
      const tokenResponse = await fetch(
        "https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
          },
          body: new URLSearchParams({ grant_type: "client_credentials" }),
          signal: AbortSignal.timeout(15000),
        }
      );
      const tokenData = await tokenResponse.json().catch(() => ({}));
      check("ტოკენი მიიღო", tokenResponse.ok && Boolean(tokenData.access_token), `HTTP ${tokenResponse.status}`);
      console.log(`       expires_in: ${tokenData.expires_in}`);

      if (tokenData.access_token) {
        const stamp = Date.now();
        const body = buildOrderRequest({
          orderId: `bog-check-${stamp}`,
          totalAmount: 1,
          subOrders: [
            { deliveryFee: 0, items: [{ productId: "bog-check", name: "შემოწმება, არ გადაიხადოთ", price: 1, quantity: 1 }] },
          ],
          callbackUrl: "https://all4kids.ge/api/payments/bog/callback",
          successUrl: "https://all4kids.ge/",
          failUrl: "https://all4kids.ge/",
        });
        const orderResponse = await fetch("https://api.bog.ge/payments/v1/ecommerce/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept-Language": "ka",
            "Idempotency-Key": crypto.randomUUID(),
            Authorization: `Bearer ${tokenData.access_token}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
        const orderData = await orderResponse.json().catch(() => ({}));
        const href = orderData?._links?.redirect?.href;
        check(
          "ბანკმა ჩვენი კალათა მიიღო",
          orderResponse.ok && Boolean(orderData.id) && Boolean(href),
          `HTTP ${orderResponse.status} ${JSON.stringify(orderData).slice(0, 300)}`
        );
        if (href) console.log(`       გადახდის გვერდი: ${href}`);

        if (orderData.id) {
          const receipt = await fetch(
            `https://api.bog.ge/payments/v1/receipt/${encodeURIComponent(orderData.id)}`,
            {
              headers: { Authorization: `Bearer ${tokenData.access_token}` },
              signal: AbortSignal.timeout(15000),
            }
          );
          const receiptData = await receipt.json().catch(() => ({}));
          const key = receiptData?.order_status?.key;
          check("სტატუსი წაიკითხა", receipt.ok, `HTTP ${receipt.status}`);
          check("ახალი შეკვეთა `created`-ია", key === "created", String(key));
          check("ბანკი ჩვენს id-ს ინახავს", receiptData?.external_order_id === `bog-check-${stamp}`);
          check(
            "ბანკის თანხა ემთხვევა",
            amountMatches(receiptData?.purchase_units?.request_amount, 1),
            String(receiptData?.purchase_units?.request_amount)
          );
          check("გადახდის გამოუყენებელი შეკვეთა ჩვენს ბაზაზე არ მოქმედებს", outcomeOf(key) === null);

          /* ჩვენი გეგმა გადაუხდელ შეკვეთაზე ბანკამდე უნდა გაჩერდეს. */
          const plan = planRefund({
            orderId: `bog-check-${stamp}`,
            amount: 1,
            orderTotal: 1,
            retry: false,
            receipt: receiptData,
          });
          check("გადაუხდელზე დაბრუნება ბანკამდე ჩერდება", !plan.ok, plan.ok ? "" : plan.reason);

          /* ბანკის დაბრუნების მისამართი, ფულის გარეშე: გადაუხდელ შეკვეთაზე
             დასაბრუნებელი არაფერია, ანუ ბანკმა უარი უნდა თქვას. ეს ამტკიცებს,
             რომ მისამართი და ავტორიზაცია სწორია (404 ან 401 სხვა ამბავს
             იტყოდა), და რომ უარს ვკითხულობთ. ნამდვილ დაბრუნებას მხოლოდ
             ნამდვილი გადახდა ამოწმებს. */
          const refund = await fetch(
            `https://api.bog.ge/payments/v1/payment/refund/${encodeURIComponent(orderData.id)}`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Idempotency-Key": refundIdempotencyKey(`bog-check-${stamp}`, "bog-check"),
                Authorization: `Bearer ${tokenData.access_token}`,
              },
              body: JSON.stringify({}),
              signal: AbortSignal.timeout(15000),
            }
          );
          const refundData = await refund.json().catch(() => ({}));
          console.log(`       დაბრუნების პასუხი: HTTP ${refund.status} ${JSON.stringify(refundData).slice(0, 300)}`);
          check("გადაუხდელის დაბრუნებაზე ბანკმა უარი თქვა", !refund.ok);
          check(
            "მისამართი და ავტორიზაცია სწორია (არც 401, არც 404)",
            refund.status !== 401 && refund.status !== 404,
            `HTTP ${refund.status}`
          );
        }
      }
    } catch (error) {
      check("ბანკთან კავშირი", false, error.message);
    }
  }
}

console.log(`\nსულ: ${passed} გავიდა, ${failed} ჩავარდა`);
/* `process.exit()` არა: Windows-ის Node `fetch`-ის შემდეგ libuv-ის
   assertion-ით ვარდება და 127-ს აბრუნებს, ყველა გავლილი შემოწმების
   მიუხედავად (იხ. AGENTS.md, sms-check). */
process.exitCode = failed > 0 ? 1 : 0;
