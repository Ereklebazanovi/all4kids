/* ==========================================================================
   საქართველოს ბანკი: მავთულის ფორმა და callback-ის შემოწმება.

   ქსელი, გასაღებები და ბაზა `src/lib/server/bog.ts`-შია. აქ მხოლოდ ის
   წერია, რაც ქსელის გარეშე უნდა შემოწმდეს: ხელმოწერა, სტატუსის თარგმანი
   და კალათის ჯამი.

   `.mjs` და არა `.ts`, იმავე მიზეზით, რის გამოც `sms/wire.mjs`: ფულის
   გზაზე ყველაზე საშიში ხარვეზი ისაა, რომელიც არაფერს ამტვრევს. ხელმოწერის
   შემოწმება, რომელიც ყოველთვის `true`-ს აბრუნებს, ბილდს გადის და ყალბ
   callback-ს გადახდილ შეკვეთად აქცევს. ასეთი წესი `bog-check.mjs`-მა
   უნდა შეამოწმოს ბილდისა და სერვერის გარეშე, თორემ ის ასლს ამოწმებს და
   არა იმას, რაც ცოცხლად მუშაობს.
   ========================================================================== */

import { createHash, createVerify } from "node:crypto";

/**
 * ბანკის საჯარო გასაღები, callback-ის ხელმოწერისთვის.
 *
 * გადმოტანილია https://api.bog.ge/docs/payments/standard-process/callback
 * გვერდის ნედლი HTML-იდან და არა ძიების შეჯამებიდან: შეჯამებამ სტრიქონები
 * არასწორად დაჭრა. `bog-check.mjs` ამოწმებს, რომ ეს ნამდვილი RSA-2048
 * გასაღებია. ბანკი თუ გასაღებს შეცვლის, ყველა callback 401-ით ჩავარდება
 * და ვერცერთ გადახდას ვერ დავადასტურებთ, ამიტომ ეს ერთადერთი ადგილია,
 * სადაც ის უნდა განახლდეს.
 */
export const BOG_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu4RUyAw3+CdkS3ZNILQh
zHI9Hemo+vKB9U2BSabppkKjzjjkf+0Sm76hSMiu/HFtYhqWOESryoCDJoqffY0Q
1VNt25aTxbj068QNUtnxQ7KQVLA+pG0smf+EBWlS1vBEAFbIas9d8c9b9sSEkTrr
TYQ90WIM8bGB6S/KLVoT1a7SnzabjoLc5Qf/SLDG5fu8dH8zckyeYKdRKSBJKvhx
tcBuHV4f7qsynQT+f2UYbESX/TLHwT5qFWZDHZ0YUOUIvb8n7JujVSGZO9/+ll/g
4ZIWhC1MlJgPObDwRkRd8NFOopgxMcMsDIZIoLbWKhHVq67hdbwpAq9K9WMmEhPn
PwIDAQAB
-----END PUBLIC KEY-----
`;

/**
 * ბანკის მხარეს შეკვეთის სიცოცხლე, წუთებში.
 *
 * **ჩვენს `ORDER_TTL_MS`-ზე (30 წუთი) მოკლე უნდა იყოს და ეს არ არის
 * დეტალი.** ჩვენთან ვადაგასული შეკვეთა მარაგს აბრუნებს და `expired`
 * ხდება. თუ ბანკის გვერდი ამის შემდეგაც მიიღებდა გადახდას, ფული
 * ჩამოიჭრებოდა შეკვეთაზე, რომელიც უკვე აღარ არსებობს და რომლის ნივთიც
 * შეიძლება სხვამ იყიდა. 15 წუთზე ბანკი თავად კეტავს გვერდს, ანუ
 * თხუთმეტწუთიანი სხვაობა ის ბუფერია, რომელიც ამ შემთხვევას ფიზიკურად
 * გამორიცხავს. `bog-check.mjs` ამ თანაფარდობას ამოწმებს.
 */
export const BOG_TTL_MINUTES = 15;

/**
 * callback-ის ხელმოწერის შემოწმება.
 *
 * ხელმოწერა ნედლ ტექსტზეა და არა გარჩეულ JSON-ზე: `JSON.parse` და უკან
 * `stringify` ველების რიგსა და რიცხვების ფორმას ცვლის (`"1.0"` ხდება
 * `1`), ანუ ნამდვილი callback ჩავარდებოდა. ამიტომ ეს ფუნქცია სტრიქონს
 * იღებს და მის გარჩევამდე იძახება.
 *
 * გასაღები არგუმენტია მხოლოდ იმისთვის, რომ შემოწმებამ საკუთარი წყვილით
 * ცადოს: ბანკის პირადი გასაღები ჩვენ არ გვაქვს და არც უნდა გვქონდეს.
 *
 * @param {string} rawBody
 * @param {string | null | undefined} signature base64, `Callback-Signature` სათაურიდან
 * @param {string} [publicKey]
 * @returns {boolean}
 */
export function verifyCallback(rawBody, signature, publicKey = BOG_PUBLIC_KEY) {
  if (typeof rawBody !== "string" || rawBody.length === 0) return false;
  if (typeof signature !== "string" || signature.trim() === "") return false;
  try {
    const verifier = createVerify("SHA256");
    verifier.update(rawBody, "utf8");
    verifier.end();
    return verifier.verify(publicKey, signature.trim(), "base64");
  } catch {
    // დაზიანებული ხელმოწერა ან გასაღები: უარი, და არა გამონაკლისი
    return false;
  }
}

/**
 * ბანკის სტატუსი ჩვენს ენაზე.
 *
 * მხოლოდ ორი სტატუსი ამთავრებს გადახდას: `completed` და `rejected`.
 * დანარჩენი (`created`, `processing`) შუალედურია და შეკვეთას არ ეხება:
 * მისი შეცვლა მათზე ნიშნავდა, რომ ჯერ არდასრულებული გადახდა ჩავარდნილად
 * ჩაითვლებოდა და მარაგი დაბრუნდებოდა, სანამ ფული ჯერ კიდევ მოძრაობს.
 *
 * თანხის დაბრუნების სტატუსები (`refund_*`) აქაც არაფერს ცვლის: დაბრუნება
 * ადმინის გადაწყვეტილებაა და ჩვენს ბუღალტერიაში ის ცალკე გზით იწერება.
 *
 * @param {unknown} key
 * @returns {"paid" | "failed" | null}
 */
export function outcomeOf(key) {
  if (key === "completed") return "paid";
  if (key === "rejected") return "failed";
  return null;
}

/** ლარი თეთრებში. ჯამი მთელ რიცხვებზე ითვლება, თორემ 0.1 + 0.2 ≠ 0.3 */
export function toTetri(amount) {
  return Math.round(Number(amount) * 100);
}

/** თეთრი ლარად, ორ ათწილადამდე */
export function fromTetri(tetri) {
  return Math.round(tetri) / 100;
}

/**
 * ემთხვევა თუ არა ბანკის თანხა ჩვენსას.
 *
 * ბანკი თანხას სტრიქონად აბრუნებს (`"100.5"`), ჩვენთან კი რიცხვია.
 * შედარება თეთრებში ხდება, რომ `"100.50"` და `100.5` ერთად ჩაითვალოს.
 *
 * @param {unknown} bankAmount
 * @param {number} ourAmount
 */
export function amountMatches(bankAmount, ourAmount) {
  const bank = Number(bankAmount);
  if (!Number.isFinite(bank)) return false;
  return toTetri(bank) === toTetri(ourAmount);
}

/**
 * ბანკის შეკვეთის მოთხოვნის სხეული.
 *
 * კალათა ქვე-შეკვეთებიდან იწყობა და არა მყიდველის მოთხოვნიდან: ფასები
 * იქ უკვე ბაზიდანაა წაკითხული (`createOrder`), ანუ ეს ერთადერთი წყაროა,
 * რომელსაც ვენდობით.
 *
 * ჯამი ორჯერ ითვლება და უნდა დაემთხვეს: ერთხელ ნივთებიდან და მიტანიდან,
 * მეორედ შეკვეთის `totalAmount`-იდან. სხვაობა ბაგს ნიშნავს და ბანკში
 * არასწორი თანხის გაგზავნას ჯობს, რომ აქვე ჩავარდეს.
 *
 * `product_id` ჩვენი პროდუქტის id-ა, `external_order_id` ჩვენი შეკვეთისა:
 * ბანკი პირველ 25 სიმბოლოს ამონაწერში წერს, ანუ მარიამი ბანკის ჩანაწერს
 * ჩვენს შეკვეთას პირდაპირ დაუკავშირებს.
 *
 * @param {{
 *   orderId: string,
 *   totalAmount: number,
 *   subOrders: { items: { productId: string, name: string, price: number, quantity: number }[], deliveryFee: number }[],
 *   callbackUrl: string,
 *   successUrl: string,
 *   failUrl: string,
 * }} input
 */
export function buildOrderRequest(input) {
  let itemsTetri = 0;
  let deliveryTetri = 0;
  /** @type {{ product_id: string, description: string, quantity: number, unit_price: number }[]} */
  const basket = [];

  for (const sub of input.subOrders) {
    deliveryTetri += toTetri(sub.deliveryFee ?? 0);
    for (const item of sub.items) {
      itemsTetri += toTetri(item.price) * item.quantity;
      basket.push({
        product_id: item.productId,
        // ბანკის გვერდზე და ამონაწერში ჩანს, ანუ გრძელი სახელი იჭრება
        description: String(item.name ?? "").slice(0, 100),
        quantity: item.quantity,
        unit_price: fromTetri(toTetri(item.price)),
      });
    }
  }

  const sumTetri = itemsTetri + deliveryTetri;
  if (sumTetri !== toTetri(input.totalAmount)) {
    throw new Error(
      `კალათის ჯამი (${fromTetri(sumTetri)}) შეკვეთის თანხას (${input.totalAmount}) არ ემთხვევა`
    );
  }
  if (basket.length === 0 || sumTetri <= 0) {
    throw new Error("ცარიელი შეკვეთა ბანკში ვერ გაიგზავნება");
  }

  return {
    callback_url: input.callbackUrl,
    external_order_id: input.orderId,
    capture: "automatic",
    ttl: BOG_TTL_MINUTES,
    purchase_units: {
      currency: "GEL",
      total_amount: fromTetri(sumTetri),
      basket,
      ...(deliveryTetri > 0 ? { delivery: { amount: fromTetri(deliveryTetri) } } : {}),
    },
    redirect_urls: {
      success: input.successUrl,
      fail: input.failUrl,
    },
  };
}

/**
 * საიდან უნდა მოვიდეს callback.
 *
 * ბანკი callback-ს მხოლოდ HTTPS მისამართზე აგზავნის. Vercel-ზე მოთხოვნის
 * საკუთარი მისამართი სწორია და ის ჯობს: preview-ზე შექმნილი შეკვეთის
 * callback იმავე preview-ზე უნდა დაბრუნდეს, რომელმაც ის შექმნა.
 *
 * ლოკალურ სერვერზე მისამართი `http://127.0.0.1`-ია და მას ბანკი ვერ
 * მიაღწევს, ამიტომ callback საიტის მთავარ მისამართზე მიდის. ეს უსაფრთხოა,
 * რადგან ბაზა ერთია: ცოცხალი საიტი ლოკალურად შექმნილ შეკვეთას იმავე
 * ბაზაში იპოვის. თუ ცოცხალ საიტზე ეს კოდი ჯერ არ დგას, დაბრუნების გვერდი
 * მაინც გადაამოწმებს გადახდას ბანკთან (`/api/orders/[id]/verify`).
 *
 * @param {string} requestOrigin
 * @param {string} siteUrl
 */
export function publicOrigin(requestOrigin, siteUrl) {
  try {
    const url = new URL(requestOrigin);
    const local =
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "::1" ||
      url.hostname.endsWith(".local");
    if (url.protocol === "https:" && !local) return url.origin;
  } catch {
    // ქვემოთ საიტის მისამართზე გადავდივართ
  }
  return new URL(siteUrl).origin;
}

/* ---------- თანხის დაბრუნება ---------- */

/**
 * დაბრუნების `Idempotency-Key`, ერთი და იგივე ყოველ ცდაზე.
 *
 * ბანკი ერთსა და იმავე გასაღებზე იმავე პასუხს აბრუნებს და მეორედ აღარ
 * აბრუნებს ფულს. სწორედ ამიტომ გასაღები შემთხვევითი არ არის: ის
 * შეკვეთიდან და მაღაზიიდან გამოიყვანება. ბანკმა თანხა დააბრუნა, ჩვენი
 * ჩაწერა კი ჩავარდა (ქსელი, ტაიმაუტი)? ადმინი ღილაკს ხელახლა აჭერს,
 * გასაღები იგივეა და ბანკი მეორედ არაფერს აბრუნებს. ორი ადმინი ერთდროულად
 * დააჭერს? იგივე. შემთხვევითი გასაღები ორივე შემთხვევაში ორმაგ დაბრუნებას
 * ნიშნავდა, ანუ მაღაზიის წილს ორჯერ.
 *
 * ბანკი UUID v4-ის ფორმას ითხოვს, ამიტომ sha256-ის პირველი 16 ბაიტი ამ
 * ფორმაში იწყობა (ვერსიის და ვარიანტის ბიტები).
 *
 * @param {string} orderId
 * @param {string} vendorId
 */
export function refundIdempotencyKey(orderId, vendorId) {
  const bytes = createHash("sha256")
    .update(`all4kids:refund:${orderId}:${vendorId}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** გადახდის მეთოდები, რომლებზეც ბანკი ნაწილობრივ დაბრუნებას აკეთებს */
export const PARTIAL_REFUND_METHODS = ["card", "google_pay", "apple_pay"];

/**
 * რა უნდა გაეგზავნოს ბანკს დასაბრუნებლად, ან რატომ არ შეიძლება.
 *
 * ბანკის ამონაწერი (`/receipt`) ჯერ იკითხება და მხოლოდ მერე იგზავნება
 * დაბრუნება, რადგან დაწყებული დაბრუნება უკან აღარ ბრუნდება (ბანკის
 * დოკუმენტაცია). ყოველი უარი ქართულად წერია, რადგან ადმინს პირდაპირ
 * ეჩვენება და შემდეგ ნაბიჯს ეუბნება.
 *
 * **სრული თუ ნაწილობრივი, შეკვეთის ჯამით წყდება და არა ამონაწერით.**
 * სხეული ყოველ ცდაზე ერთნაირი უნდა იყოს, თორემ იმავე გასაღებზე სხვა
 * მოთხოვნა წავა. ამონაწერი კი პირველი დაბრუნების შემდეგ იცვლება. სრულ
 * დაბრუნებაზე `amount` საერთოდ არ იგზავნება: ასე ბანკი მას ყველა
 * მეთოდზე იღებს, BOG-ით ავტორიზაციის ჩათვლით.
 *
 * **განმეორებით ცდაზე** (`retry`: ბანკს ეს დაბრუნება უკვე გაეგზავნა)
 * ნაშთი და სტატუსი აღარ მოწმდება: ბანკი პირველმა მოთხოვნამ უკვე შეცვალა
 * და შემოწმება ზუსტად იმ შემთხვევაში ჩავარდებოდა, რომელსაც გასაღები
 * ისედაც იცავს.
 *
 * @param {{
 *   orderId: string,
 *   amount: number,
 *   orderTotal: number,
 *   retry: boolean,
 *   receipt: {
 *     external_order_id?: string,
 *     order_status?: { key?: string },
 *     purchase_units?: { transfer_amount?: unknown, refund_amount?: unknown },
 *     payment_detail?: { transfer_method?: { key?: string } },
 *   },
 * }} input
 * @returns {{ ok: true, full: boolean, body: { amount?: number } } | { ok: false, reason: string }}
 */
export function planRefund({ orderId, amount, orderTotal, retry, receipt }) {
  if (receipt?.external_order_id !== orderId) {
    return { ok: false, reason: "ბანკის ჩანაწერი სხვა შეკვეთას ეკუთვნის. თანხა ხელით შეამოწმეთ manager.bog.ge-ზე." };
  }

  const wanted = toTetri(amount);
  if (!Number.isFinite(wanted) || wanted <= 0) {
    return { ok: false, reason: "დასაბრუნებელი თანხა ნულია." };
  }
  const full = wanted === toTetri(orderTotal);

  const method = receipt.payment_detail?.transfer_method?.key ?? "";
  if (!full && !PARTIAL_REFUND_METHODS.includes(method)) {
    return {
      ok: false,
      reason: `ეს შეკვეთა გადახდილია მეთოდით „${method || "უცნობი"}“, და მასზე ბანკი ნაწილობრივ დაბრუნებას არ აკეთებს. დააბრუნეთ ${fromTetri(wanted)} ლარი manager.bog.ge-ზე და აქ მონიშნეთ „ხელით დავაბრუნე“.`,
    };
  }

  if (!retry) {
    const status = receipt.order_status?.key ?? "";
    if (status === "refunded") {
      return {
        ok: false,
        reason: "ბანკში ეს გადახდა უკვე სრულად დაბრუნებულია. თუ ეს ხელით გააკეთეთ, აქ მონიშნეთ „ხელით დავაბრუნე“.",
      };
    }
    if (!["completed", "refunded_partially", "refund_requested"].includes(status)) {
      return { ok: false, reason: `ბანკში გადახდა დასრულებული არ არის (სტატუსი: ${status || "უცნობი"}).` };
    }

    /* ბანკი ნაწილობრივი დაბრუნების შემდეგ `transfer_amount`-ში უკვე
       დარჩენილს წერს და არა თავდაპირველს: ცოცხალ ორ-მაღაზიიან შეკვეთაზე
       (20.10.2026) ქვითარი იყო `request_amount: 0.15`, `transfer_amount:
       0.05`, `refund_amount: 0.1`. ძველი ფორმულა `transfer - refund`
       დაბრუნებულს მეორედ აკლებდა, -0.05-ს ითვლიდა და ყოველ მეორე
       დაბრუნებას უარყოფდა. დოკუმენტაცია ამ ველებს არ განმარტავს, ამიტომ
       ორი წაკითხვიდან უმცირესი აიღება: `transfer` თავისთავად და
       `request - refund`. ორივე წესზე სწორია, და თუ ბანკი ოდესმე შეცვლის
       ქცევას, შეცდომა მხოლოდ უარის მხარეს მოვა და არასდროს ზედმეტი
       დაბრუნებისა. `request_amount` თუ აკლია, რჩება `transfer - refund`:
       ესეც უარის მხარეა. `null` ცალკე მოწმდება, რადგან `Number(null)`
       ნულია და არა NaN. */
    const units = receipt.purchase_units ?? {};
    const transferred = toTetri(units.transfer_amount);
    const refunded = toTetri(units.refund_amount ?? 0);
    const requested = units.request_amount == null ? NaN : toTetri(units.request_amount);
    if (!Number.isFinite(transferred) || !Number.isFinite(refunded)) {
      return { ok: false, reason: "ბანკმა გადახდილი თანხა არ დააბრუნა. თანხა ხელით შეამოწმეთ manager.bog.ge-ზე." };
    }
    const left = Number.isFinite(requested)
      ? Math.min(transferred, requested - refunded)
      : transferred - refunded;
    if (wanted > left) {
      return {
        ok: false,
        reason: `დასაბრუნებელია ${fromTetri(wanted)} ლარი, ბანკში კი ამ გადახდიდან ${fromTetri(Math.max(left, 0))} ლარიღა დარჩა. შეამოწმეთ manager.bog.ge-ზე, ხომ არ დაბრუნდა ხელით.`,
      };
    }
  }

  return { ok: true, full, body: full ? {} : { amount: fromTetri(wanted) } };
}
