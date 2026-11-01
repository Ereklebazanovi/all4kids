import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  amountMatches,
  buildOrderRequest,
  outcomeOf,
  planRefund,
  publicOrigin,
  refundIdempotencyKey,
} from "@/lib/bog-wire.mjs";
import { applyPaymentResult } from "@/lib/server/orders";
import { SITE_URL } from "@/lib/site";
import type { Order, SubOrder } from "@/types";

/* ==========================================================================
   საქართველოს ბანკის ელ-კომერცია.

   სამი რამ ხდება აქ: ბანკში შეკვეთის გახსნა, გადახდის სტატუსის წაკითხვა
   და ამ სტატუსის ჩაწერა ჩვენს შეკვეთაზე. ხელმოწერა, კალათა და სტატუსების
   თარგმანი `bog-wire.mjs`-შია, რომ ბილდის გარეშე შემოწმდეს.

   **გადახდის შედეგი ორი გზით მოდის და ორივე ერთ ფუნქციაში ერთვება.**
   პირველი ბანკის ხელმოწერილი callback-ია (`/api/payments/bog/callback`).
   მეორე დაბრუნების გვერდია: მყიდველი ბანკიდან ბრუნდება და გვერდი ბანკს
   თავად ეკითხება (`/api/orders/[id]/verify`). მეორე საჭიროა, რადგან
   callback შეიძლება დაგვიანდეს ან საერთოდ ვერ მოაღწიოს (ლოკალური სერვერი,
   ჯერ გაუშვებელი ცვლილება), ხოლო მყიდველი შედეგს ახლა ელოდება. ორივე
   `settle()`-ში შედის, ის კი `applyPaymentResult()`-ს იძახებს, რომელიც
   იდემპოტენტურია: ორჯერ მოსული „გადახდილია" ფულს ორჯერ არ ითვლის და
   SMS-ს ორჯერ არ აგზავნის.
   ========================================================================== */

const TOKEN_URL =
  "https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token";
const API_URL = "https://api.bog.ge/payments/v1";

/** ბანკი რომ გაიჭედოს, checkout-მა ამდენზე მეტი არ უნდა ილოდინოს */
const TIMEOUT_MS = 15_000;

export class BogError extends Error {}

/**
 * გასაღებები.
 *
 * ორივე მხოლოდ დირექტორს უჩანს manager.bog.ge-ზე და მხოლოდ Vercel-ის
 * ცვლადებში უნდა იდოს. ცარიელი გასაღები აქ ხმაურით ვარდება და არა ჩუმად:
 * ბანკის რეჟიმში გასაღების გარეშე checkout-ი ისედაც ვერ იმუშავებს, ხოლო
 * ცხადი შეცდომა ლოგში ჯობს მყიდველის გაურკვეველ „ვერ მოხერხდა"-ს.
 */
function credentials(): { id: string; secret: string } {
  const id = process.env.BOG_CLIENT_ID?.trim();
  const secret = process.env.BOG_CLIENT_SECRET?.trim();
  if (!id || !secret) {
    throw new BogError("BOG_CLIENT_ID ან BOG_CLIENT_SECRET არ არის დაყენებული");
  }
  return { id, secret };
}

/* ტოკენი ინსტანციის მეხსიერებაშია. ყოველ გადახდაზე ახლის აღება ბანკს
   ორმაგ მოთხოვნას უგზავნიდა, ხოლო ფაილში ან ბაზაში შენახვა ტოკენს
   დამატებით ადგილას გაჟონავდა. */
let cachedToken: { value: string; until: number } | null = null;

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.until > Date.now()) return cachedToken.value;

  const { id, secret } = credentials();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new BogError(`ბანკის ავტორიზაცია ჩავარდა: HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) throw new BogError("ბანკმა ტოკენი არ დააბრუნა");

  /* `expires_in` დოკუმენტაციის მაგალითში 13-ნიშნა რიცხვია, ანუ ან წამია,
     ან უკვე აბსოლუტური დრო. ორაზროვან მნიშვნელობას არ ვენდობით: ტოკენი
     მაქსიმუმ ხუთი წუთი ინახება და წუთით ადრე ახლდება. */
  const seconds =
    typeof data.expires_in === "number" && data.expires_in < 86_400
      ? data.expires_in
      : 300;
  cachedToken = {
    value: data.access_token,
    until: Date.now() + Math.max(30, Math.min(seconds, 300) - 60) * 1000,
  };
  return cachedToken.value;
}

/** ბანკის API, ავტორიზაციით. 401-ზე ტოკენი ერთხელ ახლდება. */
async function bogFetch(path: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${await accessToken()}`,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status !== 401 || attempt === 1) return response;
    cachedToken = null;
  }
  throw new BogError("unreachable");
}

/**
 * ბანკში გადახდის გახსნა უკვე შექმნილი შეკვეთისთვის.
 *
 * აბრუნებს მისამართს, სადაც მყიდველი უნდა გადავიდეს. ბანკის შეკვეთის id
 * ჩვენს შეკვეთაზე იწერება (`bogOrderId`): მის გარეშე დაბრუნების გვერდი
 * ბანკს ვერ ჰკითხავდა, რა მოხდა.
 *
 * `requestOrigin` მყიდველის ბრაუზერის მისამართია. დაბრუნების ბმულები
 * სწორედ მასზე იწყობა (ლოკალურად `127.0.0.1`-ზე), callback კი მხოლოდ
 * საჯარო HTTPS მისამართზე (`publicOrigin`).
 */
export async function startBogPayment(
  orderId: string,
  requestOrigin: string
): Promise<{ redirectUrl: string; bogOrderId: string }> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const [orderSnap, subSnaps] = await Promise.all([
    orderRef.get(),
    orderRef.collection(COLLECTIONS.subOrders).get(),
  ]);
  if (!orderSnap.exists) throw new BogError("შეკვეთა ვერ მოიძებნა");
  const order = orderSnap.data() as Order;

  const back = `${requestOrigin}/checkout/success/${orderId}`;
  const body = buildOrderRequest({
    orderId,
    totalAmount: order.totalAmount,
    subOrders: subSnaps.docs.map((doc) => doc.data() as SubOrder),
    callbackUrl: `${publicOrigin(requestOrigin, SITE_URL)}/api/payments/bog/callback`,
    // ორივე ერთ გვერდზე: ის თავად ამოწმებს შედეგს და არ ენდობა ბმულს
    successUrl: back,
    failUrl: back,
  });

  const response = await bogFetch("/ecommerce/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept-Language": "ka",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    _links?: { redirect?: { href?: string } };
    message?: string;
  };
  const redirectUrl = data._links?.redirect?.href;
  if (!response.ok || !data.id || !redirectUrl) {
    throw new BogError(
      `ბანკმა შეკვეთა არ მიიღო: HTTP ${response.status} ${data.message ?? ""}`.trim()
    );
  }

  await orderRef.update({ bogOrderId: data.id, updatedAt: Date.now() });
  return { redirectUrl, bogOrderId: data.id };
}

/** ბანკის პასუხის ის ნაწილი, რომელსაც ვკითხულობთ. callback-იც ამავე ფორმისაა. */
export interface BogOrderDetails {
  order_id?: string;
  external_order_id?: string;
  order_status?: { key?: string };
  purchase_units?: { request_amount?: string | number };
}

/** გადახდის მიმდინარე მდგომარეობა ბანკიდან */
export async function fetchBogOrder(bogOrderId: string): Promise<BogOrderDetails> {
  const response = await bogFetch(`/receipt/${encodeURIComponent(bogOrderId)}`, {
    method: "GET",
  });
  if (!response.ok) {
    throw new BogError(`ბანკიდან სტატუსი ვერ მივიღეთ: HTTP ${response.status}`);
  }
  return (await response.json()) as BogOrderDetails;
}

/**
 * ბანკის პასუხის ჩაწერა ჩვენს შეკვეთაზე.
 *
 * სამი შემოწმება `applyPaymentResult`-მდე, და სამივე იმისთვისაა, რომ
 * ნამდვილი, მაგრამ **სხვა** გადახდა ჩვენს შეკვეთაზე არ დაიწეროს:
 *
 * 1. `external_order_id` ჩვენი შეკვეთის id უნდა იყოს.
 * 2. ბანკის შეკვეთის id უნდა ემთხვეოდეს იმას, რაც ჩვენ გავხსენით
 *    (`bogOrderId`). ერთ ჩვენს შეკვეთაზე ბანკში ორი რომ გაიხსნას, ძველი
 *    გადახდის შედეგი ახალს არ უნდა გადაეწეროს.
 * 3. თანხა უნდა ემთხვეოდეს. ხელმოწერა ამბობს, ვინ გამოგზავნა, და არა იმას,
 *    რომ ჩვენი შეკვეთა სწორად გაიხსნა.
 *
 * აბრუნებს შეკვეთის სტატუსს ჩაწერის შემდეგ.
 */
export async function settle(details: BogOrderDetails): Promise<Order["paymentStatus"] | null> {
  const orderId = details.external_order_id;
  if (!orderId) return null;

  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const snap = await orderRef.get();
  if (!snap.exists) {
    console.error("BOG_UNKNOWN_ORDER", orderId, details.order_id);
    return null;
  }
  const order = snap.data() as Order;

  if (order.bogOrderId && details.order_id && order.bogOrderId !== details.order_id) {
    console.error("BOG_ORDER_MISMATCH", orderId, order.bogOrderId, details.order_id);
    return order.paymentStatus;
  }

  /* დაბრუნების სტატუსი ჩვენს შეკვეთას არ ცვლის: ის ადმინის ღილაკმა უკვე
     გაატარა (`cancelWithRefund`). ბანკის საბოლოო პასუხი კი სწორედ აქ
     მოდის, და ლოგში სახელით უნდა მოიძებნოს, თუ მყიდველი იტყვის, რომ ფული
     არ მიუღია. */
  const key = details.order_status?.key ?? "";
  if (key.startsWith("refund")) {
    console.log("BOG_REFUND_STATUS", orderId, details.order_id, key);
  }

  const outcome = outcomeOf(key);
  if (!outcome) return order.paymentStatus;

  if (outcome === "paid" && !amountMatches(details.purchase_units?.request_amount, order.totalAmount)) {
    console.error(
      "BOG_AMOUNT_MISMATCH",
      orderId,
      details.purchase_units?.request_amount,
      order.totalAmount
    );
    return order.paymentStatus;
  }

  /* ფული ჩამოიჭრა, შეკვეთა კი უკვე აღარ ელოდება. `BOG_TTL_MINUTES` ამას
     გამორიცხავს, მაგრამ თუ მაინც მოხდა, ეს ერთადერთი ადგილია, სადაც ამას
     ვინმე დაინახავს: სახელით მოიძებნება Vercel-ის ლოგში და თანხა
     manager.bog.ge-დან უნდა დაბრუნდეს. */
  if (outcome === "paid" && order.paymentStatus !== "pending" && order.paymentStatus !== "paid") {
    console.error("BOG_PAID_AFTER_CLOSE", orderId, order.paymentStatus, details.order_id);
    return order.paymentStatus;
  }

  await applyPaymentResult(orderId, outcome === "paid", details.order_id);
  const fresh = await orderRef.get();
  return (fresh.data() as Order).paymentStatus;
}

/**
 * მყიდველისთვის თანხის დაბრუნება ბანკში, ერთი მაღაზიის წილით.
 *
 * ჯერ ამონაწერი იკითხება და `planRefund` წყვეტს, შეიძლება თუ არა: ბანკში
 * დაწყებული დაბრუნება უკან აღარ ბრუნდება, ანუ ყველა შემოწმება მანამდე
 * უნდა მოხდეს. გასაღები შეკვეთიდან და მაღაზიიდან გამოიყვანება
 * (`refundIdempotencyKey`), ამიტომ განმეორებითი გამოძახება ფულს მეორედ
 * არ აბრუნებს: ბანკი იმავე პასუხს იმეორებს.
 *
 * ბანკი დაბრუნებას მაშინვე იღებს და მერე ატარებს (`request_received`).
 * საბოლოო სტატუსი callback-ით მოდის და `settle()` მას ლოგში წერს.
 *
 * `beforeSend` გეგმის თანხმობის შემდეგ და ბანკის მოთხოვნამდე ეშვება:
 * სწორედ იქ იწერება `refundStartedAt`. გეგმამდე ჩაწერა ცრუ კვალს ტოვებდა
 * (ცოცხალი შეკვეთა, 20.10.2026): ბანკამდე არაფერი მისულა, რიგი კი წერდა
 * „ბანკს უკვე გაეგზავნა“, უარი იბლოკებოდა, მეორე დაჭერა კი განმეორებად
 * ცდად ითვლებოდა და გეგმის შემოწმებას საერთოდ ტოვებდა.
 *
 * აბრუნებს ბანკის `action_id`-ს, ჩვენს ჩანაწერში შესანახად.
 */
export async function refundBogPayment(input: {
  bogOrderId: string;
  orderId: string;
  vendorId: string;
  amount: number;
  orderTotal: number;
  retry: boolean;
  beforeSend?: () => Promise<unknown>;
}): Promise<{ actionId: string | null }> {
  const receipt = (await fetchBogOrder(input.bogOrderId)) as BogOrderDetails & {
    purchase_units?: {
      request_amount?: unknown;
      transfer_amount?: unknown;
      refund_amount?: unknown;
    };
    payment_detail?: { transfer_method?: { key?: string } };
  };

  const plan = planRefund({
    orderId: input.orderId,
    amount: input.amount,
    orderTotal: input.orderTotal,
    retry: input.retry,
    receipt,
  });
  if (!plan.ok) throw new BogError(plan.reason);
  await input.beforeSend?.();

  const response = await bogFetch(
    `/payment/refund/${encodeURIComponent(input.bogOrderId)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": refundIdempotencyKey(input.orderId, input.vendorId),
      },
      body: JSON.stringify(plan.body),
    }
  );
  const data = (await response.json().catch(() => ({}))) as {
    key?: string;
    action_id?: string;
    message?: string;
  };
  if (!response.ok) {
    console.error("BOG_REFUND_FAILED", input.orderId, input.vendorId, response.status, data);
    throw new BogError(
      `ბანკმა დაბრუნება არ მიიღო (HTTP ${response.status}${data.message ? `: ${data.message}` : ""}). შეამოწმეთ manager.bog.ge-ზე: თუ თანხა იქ ხელით დააბრუნეთ, აქ მონიშნეთ „ხელით დავაბრუნე“.`
    );
  }
  console.log("BOG_REFUND_SENT", input.orderId, input.vendorId, plan.body, data.key, data.action_id);
  return { actionId: data.action_id ?? null };
}
