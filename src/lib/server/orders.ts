import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getPlatformSettings } from "@/lib/server/settings";
import { deliveryDaysOf, vendorDeliveryFee } from "@/lib/delivery";
import { gel } from "@/lib/format";
import { safeStock } from "@/lib/stock";
import { CITIES, cityIn, zoneFor } from "@/lib/regions";
import {
  FULFILLMENT_LABEL,
  isAllowedTransition,
  isReturnWindowOpen,
  nextFulfillmentStatus,
} from "@/lib/order-status";
import { adminUids, notify } from "@/lib/server/notify";
import { ensureOrderLink } from "@/lib/server/order-links";
import { orderLinkPath } from "@/lib/order-link";
import { RETURN_DAYS } from "@/lib/returns";
import { TERMS_VERSION } from "@/content/legal/terms";
import { COMPANY } from "@/content/legal/company";
import type {
  FulfillmentStatus,
  Order,
  OrderItem,
  PaymentStatus,
  Product,
  SubOrder,
  SubOrderRefund,
  User,
  Vendor,
} from "@/types";

export interface CheckoutItemInput {
  productId: string;
  quantity: number;
}

export interface CheckoutInput {
  items: CheckoutItemInput[];
  customerName: string;
  customerPhone: string;
  /**
   * მყიდველის ელფოსტა.
   *
   * ადრე ის `users/{uid}`-იდან იკითხებოდა. სტუმრის ყიდვისას ანგარიშს
   * ელფოსტა არ აქვს, ამიტომ ის ფორმიდან მოდის: შეკვეთის დადასტურება
   * სადმე უნდა გავაგზავნოთ.
   */
  customerEmail: string;
  /** ქალაქი სიიდან. მიტანის ზონა და ფასი მასზეა დამოკიდებული. */
  city: string;
  deliveryAddress: string;
  /** კურიერისთვის: სადარბაზოს კოდი, დარეკვის თხოვნა და მისთანები */
  deliveryNote?: string;
  /**
   * მონიშნა თუ არა მყიდველმა თანხმობა წესებზე.
   *
   * ვერსიას კლიენტი არ აგზავნის: რომელი რედაქცია იყო ძალაში, სერვერმა
   * იცის და მხოლოდ ის შეიძლება იყოს სანდო წყარო.
   */
  termsAccepted?: boolean;
}

export class CheckoutError extends Error {}
export class CancelError extends Error {}

/**
 * გაუქმება და დაბრუნება მხოლოდ ცოცხალ მოთხოვნაზე ტარდება.
 *
 * ადმინის ფანჯარა შეიძლება დიდი ხნის წინ იყოს გახსნილი: მაღაზიამ ამასობაში
 * თავისი მოთხოვნა მოხსნა (`withdrawCancelBySeller`), ადმინმა კი მაინც
 * დააჭირა და თანხა დაბრუნდა, შეკვეთა გაუქმდა (j6-admin AD1). ამიტომ ეს
 * შემოწმება სამ ადგილასაა: ბანკამდე, ბანკის ნიშნულის ტრანზაქციაში და
 * გაუქმების ტრანზაქციაში. მოხსნა `refundStartedAt`-ის შემდეგ აღარ გადის,
 * ანუ ბანკთან წასული დაბრუნება მოთხოვნას ვეღარ დაკარგავს.
 */
export function assertOpenRequest(sub: SubOrder): void {
  if (!sub.cancelRequested && !sub.returnRequested) {
    throw new CancelError(
      "ამ შეკვეთაზე გაუქმების ან დაბრუნების მოთხოვნა აღარ არის. განაახლეთ გვერდი."
    );
  }
}

/**
 * დაბრუნების თანხა მხოლოდ მაშინ ბრუნდება, თუ გადაწყვეტილება დოკუმენტირებულია.
 *
 * ორი გზაა და ორივე ჩანაწერზე რჩება: მაღაზიამ ნივთი მიიღო და დაბრუნებას
 * დაეთანხმა (`returnConfirmation.verdict === "agree"`), ან ადმინმა თავისი
 * სახელით და მიზეზით გადაწყვიტა (`returnOverride`): მაღაზია არ პასუხობს
 * და მყიდველს გაგზავნის ქვითარი აქვს (წესები 10.7), ან მაღაზია არ ეთანხმება,
 * ადმინმა კი ორივე მხარე მოისმინა. დამკვეთის
 * შენიშვნით (30.10.2026), დავის შემთხვევაში მტკიცება ადმინზე არ უნდა იყოს.
 * შემოწმება ორ ადგილასაა: ბანკამდე (`cancelWithRefund`) და გაუქმების
 * ტრანზაქციაში, რომ ბანკამდე წასული თანხა დაუსაბუთებელი არასდროს იყოს.
 */
export function assertReturnSettleable(
  sub: SubOrder,
  override: { reason: string } | null | undefined
): void {
  if (!sub.returnRequested || sub.returnConfirmation?.verdict === "agree") return;
  if (!override?.reason.trim()) {
    throw new CancelError(
      sub.returnConfirmation
        ? "მაღაზია თანხის დაბრუნებას არ ეთანხმება. მიმოწერაში მოისმინეთ მყიდველიც: თუ მაინც აბრუნებთ, მიუთითეთ მიზეზი, თუ არა, თქვით უარი."
        : "მაღაზიას ჯერ არ დაუდასტურებია, რომ ნივთი მიიღო. დაელოდეთ დასტურს, ან, თუ თანხის დაბრუნება მის გარეშე აუცილებელია (მაგალითად, მყიდველს ფოსტის ქვითარი აქვს), მიუთითეთ მიზეზი."
    );
  }
}

/**
 * მყიდველის შეტყობინების ბმული: შეკვეთის პირადი გვერდი, ან სია.
 *
 * `/orders` მხოლოდ იმ ბრაუზერში მუშაობს, სადაც შეკვეთა გაფორმდა: სტუმრის
 * სესია სხვაგან არ არსებობს, ხოლო სხვა ანგარიშით შესულს ის სხვის
 * შეკვეთებს აჩვენებდა. ამიტომ პირადი ბმული ყოველთვის ჯობია, სია კი მხოლოდ
 * მაშინ რჩება, როცა კოდი ვერ შეიქმნა.
 */
export function buyerLink(code: string | null): { href: string; linkLabel?: string } {
  return code
    ? { href: orderLinkPath(code), linkLabel: "შეკვეთის ნახვა" }
    : { href: "/orders" };
}

/**
 * რამდენ ხანს რჩება მარაგი დაჯავშნილი გადახდის მოლოდინში.
 * საკმარისად გრძელი, რომ ბანკის გვერდზე ბარათი მშვიდად შეიყვანო,
 * საკმარისად მოკლე, რომ მიტოვებულმა checkout-მა ნივთი დიდხანს არ დაბლოკოს.
 */
export const ORDER_TTL_MS = 30 * 60 * 1000;

/** ერთ გასუფთავებაზე რამდენ ვადაგასულ შეკვეთას ვამუშავებთ */
const RELEASE_BATCH = 20;

/**
 * რამდენ ხანს რჩება ვენდორის თანხა შეყოვნებული ჩაბარების შემდეგ.
 *
 * მყიდველს კანონით 14 დღე აქვს ნივთის უპირობოდ დასაბრუნებლად. თუ ფული
 * ვენდორთან ამ ვადის გასვლამდე გავა, დაბრუნება ჩვენი ჯიბიდან ხდება.
 */
const PAYOUT_HOLD_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * მიტანის ბოლო ვადა გადახდიდან (მყიდველის პირობები, 8.6).
 *
 * ეს **მიტანის** ვადაა და არა გადარიცხვის. თუ ვენდორმა ჩაბარება არ მონიშნა,
 * ამ დღეს ჩაბარებულად ჩაითვლება და ათვლა აქედან იწყება.
 */
const DELIVERY_DEADLINE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * როდის ხდება ქვე-შეკვეთის თანხა გადარიცხვადი.
 *
 * ერთი წესი: **ჩაბარებიდან 14 დღე, ყოველთვის.** თუ ჩაბარება არ მოინიშნა,
 * ჩაბარებად ითვლება მიტანის ბოლო ვადა.
 *
 * აქ ადრე `Math.min` იდგა: „ჩაბარებიდან 14 დღე ან გადახდიდან 30, რომელიც
 * უფრო ადრე დადგება". ის ვენდორის წესების 10.1-ს იმეორებდა, მაგრამ ორ
 * ადგილას ტყდებოდა.
 *
 * პირველი, ის თავად ვენდორის წესების 10.2-ს ეწინააღმდეგებოდა („თუ თანხა
 * ამ ვადის გასვლამდე გადაირიცხება, დაბრუნება ჩვენი ან მყიდველის რისკად
 * იქცევა") და მყიდველის პირობების 10.10-საც. მე-20 დღეს ჩაბარებულ ნივთზე
 * თანხა 30-ე დღეს მწიფდებოდა, მყიდველის დაბრუნების ვადა კი 34-მდე იყო ღია.
 *
 * მეორე, და უფრო მზაკვრული: სუფთა „ჩაბარებიდან 14 დღე" სარეზერვო ვადასთან
 * ერთად ვენდორს სტიმულს აძლევდა, ჩაბარება **საერთოდ არ მოენიშნა**.
 * მე-20 დღეს მონიშვნა 34-ე დღეს ნიშნავდა, არმონიშვნა კი 30-ეს. ამიტომ
 * სარეზერვო ვადა გადარიცხვის თარიღიდან მიტანის თარიღზე გადავიდა: ახლა
 * არმონიშვნა 44-ე დღეს ნიშნავს, ანუ მონიშვნა ყოველთვის ჯობია.
 */
function payoutEligibleAt(paidAt: number, deliveredAt?: number | null): number {
  const delivered = deliveredAt ?? paidAt + DELIVERY_DEADLINE_MS;
  return delivered + PAYOUT_HOLD_MS;
}

/** ლარები, 2 ათწილადამდე, მცურავი წერტილის ცდომილების გარეშე.

    ფულის ველზე `FieldValue.increment` არ გამოიყენება. Firestore ჯამს
    თავად ითვლის, ჩვეულებრივი ათწილადებით და დამრგვალების გარეშე: ცოცხალ
    ტესტზე ვენდორის ბალანსში 0.10-ის ნაცვლად 0.0999… ჩაიწერა. ნარჩენი
    ყოველ ოპერაციაზე ემატება, და `> 0` შემოწმება „0.00 ₾ ვალს" ან
    „0.00 ₾ დასარიცხს" ხედავს იქ, სადაც არაფერია. ამიტომ ველი ტრანზაქციაში
    იკითხება, ჯამი აქ ითვლება და აქვე მრგვალდება. ერთდროული ცვლილებისგან
    ტრანზაქცია იცავს, ისევე როგორც მარაგს. */
function money(value: number): number {
  return Math.round(value * 100) / 100;
}

/* ნომერი ყველა უფასო არხს მიჰყვება; SMS საკუთარ ტექსტს კითხულობს. */
export function orderNoticeTitle(title: string, orderId: string): string {
  return `${title} #${orderId.slice(0, 8)}`;
}

/** მაღაზიის სახელი შეტყობინებისთვის, ფულის ტრანზაქციის გარეთ. */
export async function shopNameForNotice(vendorId: string): Promise<string> {
  const snap = await adminDb
    .collection(COLLECTIONS.vendors)
    .doc(vendorId)
    .get()
    .catch(() => null);
  return snap?.exists ? ((snap.data() as Vendor).businessName ?? "").trim() : "";
}

function productRef(productId: string) {
  return adminDb.collection(COLLECTIONS.products).doc(productId);
}

/**
 * ერთი და იმავე პროდუქტის რამდენიმე ჩანაწერის გაერთიანება.
 *
 * ინტერფეისი ასეთ სიას არ აგზავნის, კალათა `productId`-ით აჯგუფებს. მაგრამ
 * endpoint საჯაროა და ადრე ვალიდაცია ყოველ ჩანაწერს ცალკე ამოწმებდა: ერთი
 * ცალი მარაგზე `[{p,1},{p,1}]` ორივე შემოწმებას გადიოდა და მარაგი −1 ხდებოდა.
 * ჯამი ერთხელ ითვლება და ერთხელ მოწმდება.
 */
function mergeItems(items: CheckoutItemInput[]): Map<string, number> {
  const merged = new Map<string, number>();
  for (const item of items) {
    const productId = String(item.productId ?? "").trim();
    const quantity = Number(item.quantity);
    if (!productId) throw new CheckoutError("პროდუქტი მითითებული არ არის");
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new CheckoutError("რაოდენობა არასწორია");
    }
    merged.set(productId, (merged.get(productId) ?? 0) + quantity);
  }
  return merged;
}

/** რამდენი ერთეული უნდა დაუბრუნდეს თითოეულ პროდუქტს */
function quantitiesByProduct(subOrders: SubOrder[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const sub of subOrders) {
    for (const item of sub.items) {
      totals.set(
        item.productId,
        (totals.get(item.productId) ?? 0) + item.quantity
      );
    }
  }
  return totals;
}

interface StockWrite {
  ref: FirebaseFirestore.DocumentReference;
  stock: number;
}

/**
 * მარაგის დაბრუნების გეგმა. ჯერ კითხულობს და მხოლოდ მერე იწერება,
 * ორი მიზეზით.
 *
 * პირველი: Firestore-ის ტრანზაქცია ყველა წაკითხვას წერამდე ითხოვს.
 *
 * მეორე: `update` არარსებულ დოკუმენტზე შეცდომას აგდებს. თუ ვენდორმა
 * პროდუქტი შეკვეთის შემდეგ წაშალა, მარაგის ბრმა დაბრუნება მთელ ტრანზაქციას
 * აგდებდა და შეკვეთა სამუდამოდ `pending`-ად რჩებოდა. წაშლილი პროდუქტი ახლა
 * უბრალოდ გამოტოვდება: დასაბრუნებელი მარაგი აღარსად არის.
 */
async function planStockRestore(
  tx: FirebaseFirestore.Transaction,
  subOrders: SubOrder[]
): Promise<StockWrite[]> {
  const totals = quantitiesByProduct(subOrders);
  const ids = [...totals.keys()];
  if (ids.length === 0) return [];

  const refs = ids.map(productRef);
  const snaps = await tx.getAll(...refs);

  const plan: StockWrite[] = [];
  snaps.forEach((snap, index) => {
    if (!snap.exists) return;
    const current = safeStock((snap.data() as Product).stock);
    plan.push({ ref: refs[index], stock: current + totals.get(ids[index])! });
  });
  return plan;
}

/**
 * მარაგის ჩაწერა.
 *
 * `inStock` ყოველთვის `stock`-თან ერთად მოძრაობს. ეს ველი დუბლირებულია
 * მხოლოდ იმიტომ, რომ Firestore გამოთვლილ მნიშვნელობაზე ვერ ფილტრავს, და
 * თუ ის ჩამორჩა, ამოწურული პროდუქტი კატალოგში ფილტრში „მარაგშია" რჩება:
 * მყიდველს ვჰპირდებით ნივთს, რომელსაც checkout-ზე უარს ვეუბნებით.
 */
function writeStock(
  tx: FirebaseFirestore.Transaction,
  plan: StockWrite[],
  now: number
): void {
  for (const entry of plan) {
    tx.update(entry.ref, {
      stock: entry.stock,
      inStock: entry.stock > 0,
      updatedAt: now,
    });
  }
}

/**
 * გადახდის სტატუსი მშობელსა და ყველა ქვე-შეკვეთაზე ერთად.
 *
 * იმავე ჯიშისაა, რაც `writeStock`: ორი ველი, რომელიც ერთსა და იმავეს
 * ამბობს, ერთი ფუნქციით იწერება, რომ ვერასდროს დაშორდნენ. ერთხელ უკვე
 * დავიწვით `inStock`-ზე, სადაც წესი დაცული იყო, მაგრამ სერვერულმა
 * ტრანზაქციამ ველი უბრალოდ დაივიწყა.
 *
 * ქვე-შეკვეთას სტატუსი იმიტომ სჭირდება, რომ ვენდორის პანელი ახლა პირდაპირ
 * მათ ეკითხება და მშობელს აღარ კითხულობს. გადაუხდელი შეკვეთა ვენდორს არ
 * უნდა ეჩვენოს, ეს ფილტრი კი მშობელში იდგა.
 *
 * `vendorIds` და არა ქვე-შეკვეთების სრული ობიექტები: ჩასაწერად მხოლოდ
 * მისამართია საჭირო, ხოლო გამომძახებელი ხან სრულ ობიექტებს ფლობს და ხან
 * მხოლოდ სიას.
 */
function writePaymentStatus(
  tx: FirebaseFirestore.Transaction,
  orderRef: FirebaseFirestore.DocumentReference,
  vendorIds: string[],
  status: PaymentStatus,
  now: number,
  extra: Record<string, unknown> = {}
): void {
  tx.update(orderRef, { paymentStatus: status, updatedAt: now, ...extra });

  for (const vendorId of vendorIds) {
    tx.update(orderRef.collection(COLLECTIONS.subOrders).doc(vendorId), {
      paymentStatus: status,
      updatedAt: now,
    });
  }
}

/**
 * ქვე-შეკვეთის გაუქმება.
 *
 * `awaitingPayout` ყოველთვის `status`-თან ერთად მოძრაობს, ზუსტად ისე,
 * როგორც `inStock` მოძრაობს `stock`-თან. მიზეზიც იგივეა: გაუქმებულ
 * ქვე-შეკვეთაზე ფული ვენდორს აღარ ეკუთვნის, და თუ ეს ორი ველი ერთხელ
 * დაშორდა, გადარიცხვების სია გაუქმებულ თანხას გადასარიცხად აჩვენებდა.
 * სამივე ადგილი, სადაც ქვე-შეკვეთა უქმდება (ჩავარდნილი გადახდა, ვადის
 * ამოწურვა, ადმინის გაუქმება), ამ ერთ ფუნქციაზე გადის.
 */
function cancelSub(
  tx: FirebaseFirestore.Transaction,
  ref: FirebaseFirestore.DocumentReference,
  now: number,
  extra: Record<string, unknown> = {}
): void {
  tx.update(ref, {
    status: "cancelled",
    cancelledAt: now,
    awaitingPayout: false,
    // გაუქმებულს მომწიფების თარიღიც ეხსნება, თორემ სიაში ვადის შემდეგ ამოტივტივდება
    payoutEligibleAt: null,
    /* ორივე მოთხოვნა ერთად ითიშება: რიგი ორ ველზე დგას და გატარებული
       ჩანაწერი ვერც ერთში აღარ უნდა გამოჩნდეს. */
    cancelRequested: false,
    returnRequested: false,
    updatedAt: now,
    ...extra,
  });
}

/**
 * ქმნის შეკვეთას Split Cart-ის პრინციპით:
 * ერთი Order (მთლიანი გადასახდელი) + თითო ვენდორზე ერთი SubOrder.
 *
 * ყველაფერი ერთ ტრანზაქციაში ხდება: ფასები ბაზიდან იკითხება (კლიენტს არ ვენდობით),
 * მარაგი მოწმდება და მაშინვე იჭრება, რომ ორმა მყიდველმა ერთი და იგივე ბოლო
 * ერთეული ვერ იყიდოს გადახდის მიმდინარეობისას.
 */
export async function createOrder(
  customerUid: string,
  input: CheckoutInput
): Promise<{ orderId: string; totalAmount: number }> {
  const merged = mergeItems(input.items);
  if (merged.size === 0) {
    throw new CheckoutError("კალათა ცარიელია");
  }

  /* თანხმობა სერვერზეც მოწმდება და არა მხოლოდ ჩექბოქსით: `/api/orders`
     საჯარო endpoint-ია და პირობებზე თანხმობა სწორედ ის რამაა, რაზეც
     შემდეგ დავეყრდნობით. */
  if (input.termsAccepted !== true) {
    throw new CheckoutError("დაეთანხმეთ წესებსა და პირობებს");
  }

  const settings = await getPlatformSettings();
  if (!settings.checkoutEnabled) {
    throw new CheckoutError("გადახდები დროებით გათიშულია");
  }

  // ქალაქი სიიდან უნდა იყოს: თავისუფალ ტექსტზე ზონას ვერ დავადგენთ
  const city = input.city.trim();
  if (!CITIES.includes(city)) {
    throw new CheckoutError("აირჩიეთ ქალაქი სიიდან");
  }
  const zone = zoneFor(city);

  /* ვადაგასული ჯავშნები სწორედ აქ თავისუფლდება. ეს ერთადერთი მომენტია,
     როცა დაკავებული მარაგი მართლა ვინმეს სჭირდება, ამიტომ დამლაგებელი
     სამუშაოს მოსვლას არ ველოდებით. თუ ჩავარდა, checkout მაინც უნდა
     გაგრძელდეს: გაწმენდა დამხმარეა და არა წინაპირობა. */
  try {
    await releaseExpiredOrders();
  } catch (error) {
    console.error("releaseExpiredOrders failed", error);
  }

  const orderRef = adminDb.collection(COLLECTIONS.orders).doc();

  const totalAmount = await adminDb.runTransaction(async (tx) => {
    // ---- ყველა წაკითხვა ჯერ (Firestore-ის მოთხოვნა) ----
    const productIds = [...merged.keys()];
    const productSnaps = await tx.getAll(...productIds.map(productRef));

    const products = new Map<string, Product>();
    productSnaps.forEach((snap) => {
      if (snap.exists) {
        const data = snap.data() as Omit<Product, "id">;
        /* გაფუჭებული მარაგი ნულია: `NaN < quantity` ტყუილია და ასეთი
           ნივთი უსასრულოდ იყიდებოდა (j6-vendor V3). */
        products.set(snap.id, { ...data, stock: safeStock(data.stock), id: snap.id });
      }
    });

    // ვალიდაცია: არსებობს, გამოქვეყნებულია, მარაგი ყოფნის
    for (const [productId, quantity] of merged) {
      const product = products.get(productId);
      if (!product) throw new CheckoutError("პროდუქტი ვეღარ მოიძებნა");
      if (product.status !== "approved") {
        throw new CheckoutError(`„${product.name}" აღარ იყიდება`);
      }
      if (product.stock < quantity) {
        throw new CheckoutError(
          `„${product.name}" მარაგშია მხოლოდ ${product.stock} ცალი`
        );
      }
    }

    const vendorIds = [...new Set([...products.values()].map((p) => p.vendorId))];
    const vendorSnaps = await tx.getAll(
      ...vendorIds.map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id))
    );
    const vendors = new Map<string, Vendor>();
    vendorSnaps.forEach((snap) => {
      if (snap.exists) {
        vendors.set(snap.id, { ...(snap.data() as Omit<Vendor, "id">), id: snap.id });
      }
    });

    /* ელფოსტა ფორმიდან მოდის, თუ მითითებულია. სტუმარს ანგარიშზე ის არ
       აქვს, დარეგისტრირებულს კი ფორმაში წინასწარ ჩაუწერია, ანუ ორივე
       შემთხვევაში იგივე მისამართია. თუ ფორმა ცარიელია, ანგარიშს ვეკითხებით. */
    let customerEmail = input.customerEmail.trim();
    if (!customerEmail) {
      const customerSnap = await tx.get(
        adminDb.collection(COLLECTIONS.users).doc(customerUid)
      );
      customerEmail = customerSnap.exists
        ? ((customerSnap.data() as User).email ?? "")
        : "";
    }

    // ---- გაანგარიშება ვენდორების მიხედვით ----
    const byVendor = new Map<string, OrderItem[]>();
    for (const [productId, quantity] of merged) {
      const product = products.get(productId)!;
      const list = byVendor.get(product.vendorId) ?? [];
      list.push({
        productId: product.id,
        name: product.name,
        // ფასი ბაზიდან, არა კლიენტიდან
        price: product.salePrice ?? product.price,
        quantity,
        image: product.images[0] ?? "",
      });
      byVendor.set(product.vendorId, list);
    }

    const now = Date.now();
    const subOrders: SubOrder[] = [];
    let grandTotal = 0;

    for (const [vendorId, items] of byVendor) {
      /* საკუთარი ნივთის ყიდვა აკრძალულია და ეს სამ რამეს იცავს ერთდროულად.
         გაყიდვების რიცხვი და რეიტინგი ხელოვნურად არ იბერება; შეფასება
         ჩაბარებულ შეკვეთაზეა მიბმული, ანუ სხვა შემთხვევაში ვენდორი
         საკუთარ თავს დაწერდა ხუთ ვარსკვლავს; და ფული არ დადის წრეზე
         საკომისიოს გავლით.

         შემოწმება სერვერზეა, რადგან კალათის დამალვა მხოლოდ მოხერხებულობაა:
         ვინც API-ს პირდაპირ დაუძახებს, ინტერფეისს ვერ ეკითხება. */
      if (vendorId === customerUid) {
        throw new CheckoutError(
          "საკუთარი მაღაზიის ნივთს ვერ იყიდით. ამოიღეთ ის კალათიდან."
        );
      }

      const vendor = vendors.get(vendorId);
      /* შეცდომა ამბობს, რომელი მაღაზიაა და რა ქნას მყიდველმა. „ერთ-ერთი
         გამყიდველი დროებით მიუწვდომელია" არც ერთს არ ეუბნებოდა, ანუ
         მყიდველი გადახდის ეკრანზე ჩიხში რჩებოდა. */
      if (!vendor || vendor.status !== "approved") {
        throw new CheckoutError(
          vendor
            ? `„${vendor.businessName}" ამჟამად არ იღებს შეკვეთებს. ამოიღეთ მისი ნივთები კალათიდან.`
            : "ერთ-ერთი მაღაზია ამჟამად არ იღებს შეკვეთებს. დაბრუნდით კალათაში და ამოიღეთ მისი ნივთები."
        );
      }

      const itemsTotal = money(
        items.reduce((sum, i) => sum + i.price * i.quantity, 0)
      );

      /* მიტანა ზონის მიხედვით. `null` ნიშნავს, რომ ვენდორი აქ არ ზიდავს,
         და ეს შეცდომა ვენდორს სახელით ასახელებს: „ერთ-ერთი გამყიდველი"
         მყიდველს არ ეუბნება, რომელი ნივთი უნდა მოხსნას კალათიდან. */
      const deliveryFee = vendorDeliveryFee(
        vendor,
        zone,
        itemsTotal,
        settings.defaultDeliveryFee
      );
      if (deliveryFee === null) {
        throw new CheckoutError(
          `„${vendor.businessName}" ${cityIn(input.city)} მიტანას არ ახორციელებს. ამოიღეთ მისი ნივთები კალათიდან.`
        );
      }

      /* ვადა იმავე ზონაზე იკითხება, რომელზეც ტარიფი დაითვალა, და
         ქვე-შეკვეთაში ფიქსირდება. ვენდორის დოკუმენტი ტრანზაქციაში უკვე
         წაკითხულია, ანუ დამატებითი წაკითხვა არსად ჩნდება. */
      const deliveryDays = deliveryDaysOf(vendor, zone).days;

      const commissionPercent =
        vendor.commissionPercent ?? settings.defaultCommissionPercent;
      const commissionAmount = money((itemsTotal * commissionPercent) / 100);
      // მიტანის თანხა ვენდორს რჩება, კურიერზე ის აგებს პასუხს
      const vendorEarnings = money(itemsTotal - commissionAmount + deliveryFee);

      subOrders.push({
        id: vendorId,
        orderId: orderRef.id,
        vendorId,
        items,
        itemsTotal,
        deliveryFee,
        deliveryDays,
        commissionPercent,
        commissionAmount,
        vendorEarnings,
        status: "new",
        paidOutAt: null,
        /* მიტანისთვის საჭირო მონაცემები აქვე იწერება, რომ ქვე-შეკვეთა
           თვითკმარი იყოს და ვენდორს მშობელი შეკვეთის კითხვა არ სჭირდებოდეს.
           იქ მყიდველის ელფოსტაც წერია და სხვა გამყიდველების ვინაობაც. */
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        city,
        deliveryAddress: input.deliveryAddress,
        // შემდგომი ცვლილება მხოლოდ `writePaymentStatus`-ით ხდება
        paymentStatus: "pending",
        // შეკვეთა ჯერ გადაუხდელია, ანუ გადასარიცხი არაფერია
        awaitingPayout: false,
        deliveredAt: null,
        payoutEligibleAt: null,
        cancelRequested: false,
        cancelledAt: null,
        createdAt: now,
        updatedAt: now,
      });

      grandTotal = money(grandTotal + itemsTotal + deliveryFee);
    }

    // ---- ჩაწერა ----
    const order: Order = {
      id: orderRef.id,
      customerUid,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerEmail,
      city,
      deliveryAddress: input.deliveryAddress,
      ...(input.deliveryNote?.trim()
        ? { deliveryNote: input.deliveryNote.trim() }
        : {}),
      totalAmount: grandTotal,
      paymentStatus: "pending",
      vendorIds: [...byVendor.keys()],
      expiresAt: now + ORDER_TTL_MS,
      // რედაქცია სერვერიდან: მხოლოდ ჩვენ ვიცით, რომელი ტექსტი ეწერა გვერდზე
      acceptedTerms: { version: TERMS_VERSION, at: now },
      createdAt: now,
      updatedAt: now,
    };
    tx.set(orderRef, order);

    for (const sub of subOrders) {
      tx.set(orderRef.collection(COLLECTIONS.subOrders).doc(sub.vendorId), sub);
    }

    // მარაგის რეზერვაცია. `stock` ტრანზაქციაში წაკითხულია, ანუ ზუსტი
    // მნიშვნელობა ვიცით და `inStock`-საც მასთან ერთად ვწერთ.
    writeStock(
      tx,
      [...merged].map(([productId, quantity]) => ({
        ref: productRef(productId),
        stock: products.get(productId)!.stock - quantity,
      })),
      now
    );

    return grandTotal;
  });

  return { orderId: orderRef.id, totalAmount };
}

/**
 * გადახდის შედეგის დაფიქსირება.
 * წარმატებისას, ვენდორების დასარიცხი ბალანსი იზრდება;
 * წარუმატებლობისას, დაჯავშნილი მარაგი ბრუნდება უკან.
 */
export async function applyPaymentResult(
  orderId: string,
  success: boolean,
  paymentId?: string
): Promise<void> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);

  /* შეტყობინებები ტრანზაქციის შემდეგ იგზავნება, ამიტომ საჭირო მონაცემი აქ
     გროვდება. `=` და არა `push`: ტრანზაქცია შეიძლება ხელახლა გაეშვას და
     დაგროვება დუბლიკატებს მოგვცემდა. */
  let paidVendors: { vendorId: string; earnings: number }[] = [];
  /* მყიდველის ქვითრისთვის საჭირო მონაცემი. ტრანზაქციის შიგნით ისედაც
     იკითხება, ანუ ცალკე წაკითხვა არ სჭირდება. მასივია და არა ცალკე ცვლადი,
     იმავე მიზეზით რაც ზემოთ: ხელახლა გაშვება არაფერს აგროვებს. */
  let receipts: {
    uid: string;
    email: string;
    /* ნომერი შეკვეთიდან და არა ანგარიშიდან, სწორედ სტუმრის გამო: მას
       `users/{uid}` დოკუმენტი არ აქვს, ანუ SMS სხვა წყაროდან ვერ იპოვიდა
       მისამართს. */
    phone: string;
    lines: string[];
  }[] = [];
  /* ჯამი ადმინის შეტყობინებისთვის. ტრანზაქციის გარეთ, იმავე მიზეზით რაც
     ზემოთ ორი: `order` მხოლოდ მის შიგნით არსებობს. */
  let paidTotal = 0;
  /* მყიდველის სახელი ადმინის შეტყობინებისთვის, იხ. ქვემოთ, რატომ */
  let buyerName = "";

  await adminDb.runTransaction(async (tx) => {
    paidVendors = [];
    receipts = [];
    paidTotal = 0;
    buyerName = "";

    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new CheckoutError("შეკვეთა ვერ მოიძებნა");

    const order = orderSnap.data() as Order;
    /* იდემპოტენტურობა, გადახდის დადასტურება ორჯერ არ უნდა ჩაითვალოს.
       აქვე იჭრება ის შემთხვევაც, როცა ვადა უკვე ამოიწურა და მარაგი
       დაბრუნდა: `expired` აღარ არის `pending` და მეორედ არაფერი მოხდება. */
    if (order.paymentStatus !== "pending") return;

    const subSnaps = await tx.get(orderRef.collection(COLLECTIONS.subOrders));
    const subOrders = subSnaps.docs.map((d) => d.data() as SubOrder);

    // წაკითხვები წერამდე: ჩავარდნისას მარაგი უნდა დაბრუნდეს
    const restore = success ? [] : await planStockRestore(tx, subOrders);
    /* წარმატებისას კი ვენდორების ბალანსი, რომ ახალი ჯამი აქ დავითვალოთ
       (იხ. `money`). გაუქმებულ ქვე-შეკვეთას თანხა არ ერიცხება, ამიტომ მისი
       ვენდორი არც იკითხება. */
    const earners = success
      ? subOrders.filter((sub) => sub.status !== "cancelled")
      : [];
    const balances = new Map(
      (earners.length > 0
        ? await tx.getAll(
            ...earners.map((sub) =>
              adminDb.collection(COLLECTIONS.vendors).doc(sub.vendorId)
            )
          )
        : []
      ).map((snap) => [
        snap.id,
        (snap.data() as Vendor | undefined)?.pendingBalance ?? 0,
      ])
    );

    const now = Date.now();

    writePaymentStatus(
      tx,
      orderRef,
      subOrders.map((sub) => sub.vendorId),
      success ? "paid" : "failed",
      now,
      paymentId ? { paymentId } : {}
    );

    if (success) {
      for (const sub of subOrders) {
        /* გაუქმებული ქვე-შეკვეთა გამოტოვდება. ეს კიდეა და არა თეორია:
           ადმინს გადაუხდელი შეკვეთის გაუქმებაც შეუძლია, და თუ ამის შემდეგ
           გადახდა შემოვიდოდა, ვენდორს ერიცხებოდა თანხა ქვე-შეკვეთაზე,
           რომელიც უკვე გაუქმებული იყო. */
        if (sub.status === "cancelled") continue;

        /* ამ წუთიდან თანხა ვენდორს ეკუთვნის და გადარიცხვას ელოდება, თუმცა
           ჯერ არ მწიფდება: `payoutEligibleAt` ამბობს, როდიდან შეიძლება მისი
           გატარება. ჩაბარებამდე ეს სარეზერვო ჭერია, ჩაბარებისას კი წინ
           იწევს. ვენდორი, რომელმაც ჩაბარება უკვე მონიშნა (იშვიათი, მაგრამ
           შესაძლებელი გადახდის დადასტურებამდე), მაშინვე სწორ თარიღს იღებს. */
        tx.update(orderRef.collection(COLLECTIONS.subOrders).doc(sub.vendorId), {
          awaitingPayout: true,
          payoutEligibleAt: payoutEligibleAt(now, sub.deliveredAt),
          updatedAt: now,
        });
        tx.update(adminDb.collection(COLLECTIONS.vendors).doc(sub.vendorId), {
          pendingBalance: money(
            (balances.get(sub.vendorId) ?? 0) + sub.vendorEarnings
          ),
          updatedAt: now,
        });

        paidVendors.push({
          vendorId: sub.vendorId,
          earnings: sub.vendorEarnings,
        });
      }

      /* ქვითრის სტრიქონები: ნივთები ყველა მაღაზიიდან ერთად, ბოლოს ჯამი.
         მყიდველისთვის შეკვეთა ერთია, თუნდაც ის სამ მაღაზიაზე იყოს
         გაყოფილი, ამიტომ ჩამონათვალიც ერთია. */
      const lines: string[] = [];
      let delivery = 0;
      for (const sub of subOrders) {
        if (sub.status === "cancelled") continue;
        for (const item of sub.items) {
          lines.push(`${item.name} x${item.quantity}: ${gel(item.price * item.quantity)}`);
        }
        delivery += sub.deliveryFee;
      }
      /* მიტანა ცალკე სტრიქონია, თორემ ქვითარი არ ჯამდება: ნივთების ჯამსა და
         გადახდილ თანხას შორის სხვაობა რჩება და მყიდველი სწორედ მას შეამჩნევს.
         ტარიფი თითო მაღაზიაზეა, ამიტომ ერთ შეკვეთაში ის შეიძლება რამდენიმე
         მაღაზიის ჯამი იყოს. */
      if (delivery > 0) lines.push(`მიტანა: ${gel(delivery)}`);
      lines.push(`სულ გადახდილი: ${gel(order.totalAmount)}`);
      paidTotal = order.totalAmount;
      buyerName = order.customerName?.trim() ?? "";

      receipts = [
        {
          uid: order.customerUid,
          email: order.customerEmail ?? "",
          phone: order.customerPhone ?? "",
          lines,
        },
      ];
      return;
    }

    writeStock(tx, restore, now);
    for (const sub of subOrders) {
      cancelSub(
        tx,
        orderRef.collection(COLLECTIONS.subOrders).doc(sub.vendorId),
        now
      );
    }
  });

  /* ეს არის ერთადერთი შეტყობინება, რომელზეც ფული დგას: ვენდორმა შეკვეთა
     წუთებში უნდა დაინახოს, თორემ მყიდველი უპასუხოდ რჩება. სწორედ ამიტომ
     მიდის SMS-იც, დანარჩენ მოვლენებზე კი არა. ნომერი აქ არ იკითხება:
     მაღაზიის ნომერი `vendors/{uid}`-ზე წერია და მას `notify()` პოულობს. */
  const shopNames = await Promise.all(
    paidVendors.map(({ vendorId }) => shopNameForNotice(vendorId))
  );
  await notify(
    paidVendors.map(({ vendorId, earnings }, index) => ({
      uid: vendorId,
      type: "order.paid" as const,
      title: orderNoticeTitle("ახალი შეკვეთა", orderId),
      /* მაღაზიის სახელი აპსა და ფოსტაში: ერთ ადამიანს რამდენიმე მაღაზია
         შეიძლება ჰქონდეს, და ცოცხალ ტესტზე ორი ერთნაირი შეტყობინება
         ერთმანეთისგან ვერ გაირჩა. SMS-ში არა: სახელი 70 სიმბოლოს
         გადააჭარბებდა და ყოველი შეკვეთის SMS ორმაგი ფასი გახდებოდა. */
      body: `${shopNames[index] ? `მაღაზია „${shopNames[index]}“. ` : ""}${buyerName || "მყიდველი"}: გადახდა დადასტურდა, თქვენი წილი ${earnings} ლარი. დაადასტურეთ და გააგზავნეთ.`,
      href: "/vendor/orders",
      sms: { event: "vendor_new_order" as const, orderId },
    }))
  );

  /* მყიდველის ქვითარი.

     აქამდე გადახდის შემდეგ მას არაფერი მისდიოდა. რეგისტრირებული მყიდველი
     შეკვეთას მაინც ხედავდა `/orders`-ზე, სტუმარს კი ხელში არაფერი რჩებოდა:
     სწორედ ის ადამიანი, ვისაც ყველაზე მეტად სჭირდება დადასტურება, ვერაფერს
     იღებდა. ტელეფონი ყოველთვის გვაქვს, ფოსტა კი არჩევითია: ბევრ მშობელს
     ის არ აქვს ან არ ხსნის, ამიტომ ქვითრის მთავარი გზა SMS-ია და მისი
     ბმული.

     `email` და `phone` პირდაპირ მიდის სწორედ სტუმრის გამო: მისი `users/{uid}`
     დოკუმენტი არ არსებობს და ანგარიშიდან წაკითხვა ვერაფერს დააბრუნებდა.
     ზარი მას არც დასჭირდება, ის ისედაც არ შედის. */
  /* ბმული ქვითარს მიჰყვება: SMS-შიც და წერილშიც. სტუმრად მყიდველს სხვა
     გზა თავის შეკვეთამდე არ აქვს, იხ. `lib/order-link.ts`. მხოლოდ მაშინ
     იქმნება, როცა ქვითარი ნამდვილად გადის. */
  const link = receipts.length > 0 ? await ensureOrderLink(orderId) : null;
  await notify(
    receipts.map((paid) => ({
      uid: paid.uid,
      email: paid.email,
      phone: paid.phone,
      type: "order.paid" as const,
      title: orderNoticeTitle("შეკვეთა მიღებულია", orderId),
      body: `მაღაზიები: ${shopNames.map((name) => name || "მაღაზია").join(", ")}. გადახდა დადასტურდა. მაღაზიები შეკვეთას დაადასტურებენ და გამოგზავნიან, სტატუსს ყოველ ეტაპზე შეგატყობინებთ. გაგზავნამდე შეკვეთის გაუქმება ამ ბმულიდანაც შეგიძლიათ.`,
      lines: paid.lines,
      ...buyerLink(link),
      sms: { event: "order_created" as const, orderId, link },
    }))
  );

  /* ადმინის ასლი.

     აქამდე ადმინს ახალ შეკვეთაზე არაფერი მისდიოდა: შეტყობინება მხოლოდ
     გამონაკლისებზე მიდიოდა (დაბრუნების და გაუქმების მოთხოვნა, მოდერაცია),
     წარმატებულ გაყიდვაზე კი არა. ფაუნდერის გადაწყვეტილება, 21 სექტემბერი:
     პლატფორმის დირექტორს გაყიდვების სრული სურათი უნდა ჰქონდეს და არა
     მხოლოდ პრობლემების.

     `paidVendors.length` და არა `subOrders.length`: გაუქმებული ქვე-შეკვეთა
     ზემოთ გამოტოვებულია, ანუ ადმინმა უნდა დაინახოს, რამდენ მაღაზიას
     ერგო ფული და არა რამდენი იყო კალათაში.

     SMS-ს ეს მოვლენა განზრახ არ ატარებს: ფასიანი არხის ქვესიმრავლე
     ხუთია და ადმინის ინფორმირება მასში არ შედის. მეილი და in-app
     `notify()`-ს ისედაც ავტომატურად მიაქვს.

     მყიდველის სახელი ტექსტშია ორი მიზეზით. ადმინს „ვინ იყიდა" სჭირდება
     და არა მხოლოდ ნომერი. მეორე მიზეზი ხარვეზია, რომელიც ცოცხლად
     გამოჩნდა: `sendEmail` სატესტო წერილს `[e2e]` ნიშნით ცნობს, ეს
     შეტყობინება კი მხოლოდ ნომერსა და თანხას შეიცავდა, ანუ ნიშანი მასში
     ვერასდროს ხვდებოდა. `e2e-orders`-ის ერთმა გაშვებამ ნამდვილ ადმინს
     ათეულობით „ახალი შეკვეთა" გაუგზავნა იმ შეკვეთებზე, რომლებიც
     ტესტმა შემდეგ წაშალა. სატესტო მყიდველის სახელი ყოველთვის `[e2e]`-ით
     იწყება (სასუფთავებელიც შეკვეთებს სწორედ ამ ველით პოულობს), ანუ
     ფილტრი ახლა თავად იჭერს მას, მიუხედავად იმისა, როგორ გაეშვა სერვერი. */
  if (paidVendors.length > 0) {
    await notify(
      (await adminUids()).map((uid) => ({
        uid,
        type: "order.paid" as const,
        title: `ახალი შეკვეთა #${orderId.slice(0, 8)}`,
        body: `${buyerName ? `${buyerName}: ` : ""}${gel(paidTotal)}, ${paidVendors.length} მაღაზია.`,
        href: "/admin/orders",
      }))
    );
  }
}

/**
 * ერთი ვადაგასული შეკვეთის გათავისუფლება.
 * ცალკე ტრანზაქციაა, რომ ერთის ჩავარდნამ დანარჩენები არ დააგდოს.
 */
async function releaseOne(
  orderRef: FirebaseFirestore.DocumentReference
): Promise<boolean> {
  return adminDb.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) return false;

    const order = orderSnap.data() as Order;
    // ამასობაში გადაიხადეს ან უკვე დამუშავდა
    if (order.paymentStatus !== "pending") return false;
    // ვადა ტრანზაქციაშივე მოწმდება, თორემ მოთხოვნასა და ჩაწერას შორის
    // შემოსული გადახდა უკვე გადახდილ შეკვეთას გააუქმებდა
    if ((order.expiresAt ?? Number.POSITIVE_INFINITY) > Date.now()) return false;

    const subSnaps = await tx.get(orderRef.collection(COLLECTIONS.subOrders));
    const subOrders = subSnaps.docs.map((d) => d.data() as SubOrder);
    const restore = await planStockRestore(tx, subOrders);

    const now = Date.now();
    writePaymentStatus(
      tx,
      orderRef,
      subOrders.map((sub) => sub.vendorId),
      "expired",
      now
    );
    writeStock(tx, restore, now);
    for (const sub of subOrders) {
      cancelSub(
        tx,
        orderRef.collection(COLLECTIONS.subOrders).doc(sub.vendorId),
        now
      );
    }
    return true;
  });
}

/**
 * ვადაგასული, გადაუხდელი შეკვეთების გათავისუფლება.
 *
 * მარაგი შეკვეთის შექმნისთანავე იჭრება, რომ ორმა მყიდველმა ერთი ბოლო
 * ერთეული ვერ იყიდოს. დაბრუნების ერთადერთი გზა კი ჩავარდნილი გადახდა იყო:
 * თუ მყიდველმა ბრაუზერი დახურა, ნივთი სამუდამოდ დაკავებული რჩებოდა და
 * ვენდორისთვის უბრალოდ ქრებოდა მარაგიდან, მიზეზის გარეშე.
 *
 * აბრუნებს გათავისუფლებულთა რაოდენობას.
 */
export async function releaseExpiredOrders(
  limit = RELEASE_BATCH
): Promise<number> {
  const snap = await adminDb
    .collection(COLLECTIONS.orders)
    .where("paymentStatus", "==", "pending")
    .where("expiresAt", "<=", Date.now())
    .limit(limit)
    .get();

  let released = 0;
  for (const doc of snap.docs) {
    try {
      if (await releaseOne(doc.ref)) released += 1;
    } catch (error) {
      // ერთი ჩავარდნილი შეკვეთა დანარჩენების გასუფთავებას არ უნდა აჩერებდეს
      console.error("releaseOne failed", doc.id, error);
    }
  }
  return released;
}

/**
 * ქვე-შეკვეთის შესრულების სტატუსი.
 *
 * ადრე ამას ვენდორი პირდაპირ წერდა Firestore-ში. ახლა ეს ფულის ოპერაციაა:
 * „ჩაბარებულად" მონიშვნა იწყებს როგორც მყიდველის 14 დღიან დაბრუნების ვადას,
 * ისე ვენდორის თანხის მომწიფებას. კლიენტზე ნაწერი თარიღი კი იმას ნიშნავს,
 * რომ სისტემის საათი მყიდველის ბრაუზერშია, ხოლო თარიღის უკან გადაწევით
 * თანხის ადრე მიღება შეიძლება. ამიტომ თარიღს სერვერი წერს.
 *
 * `cancelled` აქ განზრახ არ ჯდება: გაუქმება ფულს აბრუნებს და მხოლოდ
 * ადმინის ხელშია (`cancelSubOrder`).
 *
 * ეტაპების რიგიც აქ მოწმდება და არა მხოლოდ პანელში. ინტერფეისი ერთ ღილაკს
 * აჩენს, მაგრამ პირდაპირი API მოთხოვნით ვენდორს შეეძლო გადახდისთანავე
 * „მიწოდებული" დაეწერა: ნივთი არსად გაგზავნილი, თანხა ორი კვირით ადრე
 * მომწიფებული, ხოლო მყიდველის 14 დღიანი დაბრუნების ვადა, რომელსაც
 * მომსახურების პირობების 10.10 სწორედ ამ თარიღიდან ითვლის, ამოწურული
 * მანამ, სანამ ნივთი ხელში მოხვდებოდა.
 *
 * ადმინზე რიგი არ ვრცელდება: ის ვენდორის შეცდომას ასწორებს და უკან
 * დაბრუნებაც სჭირდება. `deliveredAt` ისედაც ერთხელ იწერება, ანუ წინ და უკან
 * გადაყვანით ათვლა თავიდან არ იწყება.
 */
export async function setSubOrderStatus(
  orderId: string,
  vendorId: string,
  status: Exclude<FulfillmentStatus, "cancelled">,
  { asAdmin = false }: { asAdmin?: boolean } = {}
): Promise<{ deliveredAt: number | null; payoutEligibleAt: number | null }> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);

  /* რაც ჩაიწერა, ის ბრუნდება ეკრანზე. ადრე პანელი მხოლოდ სტატუსს
     ცვლიდა და გადახდისას დაწერილ სარეზერვო თარიღს ტოვებდა („გადახდიდან
     44 დღე"), ანუ ჩაბარების შემდეგ 15 ნოემბრის ნაცვლად 15 დეკემბერს
     აჩვენებდა, სანამ გვერდს არ განაახლებდი (ცოცხალი ტესტი, 01.11.2026). */
  let written = { deliveredAt: null as number | null, payoutEligibleAt: null as number | null };

  let customerUid: string | null = null;
  // სტუმარს ანგარიში არ აქვს, ანუ მისამართიც და ნომერიც მხოლოდ შეკვეთაშია
  let customerEmail = "";
  let customerPhone = "";
  /* პირველად იგზავნება თუ არა ეს ამანათი. მხოლოდ ამ შემთხვევაში მიდის SMS,
     იხ. `shippedAt`-ის კომენტარი ქვემოთ. `=` და არა `||=`: ტრანზაქცია
     შეიძლება ხელახლა გაეშვას და დაგროვება ტყუილს დაწერდა. */
  let firstShipment = false;
  // შეკვეთის პირადი ბმულის კოდი, თუ უკვე არსებობს: ზედმეტ წაკითხვას ზოგავს
  let linkCode: string | null = null;

  await adminDb.runTransaction(async (tx) => {
    customerUid = null;
    customerEmail = "";
    customerPhone = "";
    firstShipment = false;
    linkCode = null;

    const snap = await tx.get(subRef);
    if (!snap.exists) throw new CancelError("ქვე-შეკვეთა ვერ მოიძებნა");

    const sub = snap.data() as SubOrder;
    if (sub.status === "cancelled") {
      throw new CancelError("გაუქმებული შეკვეთის სტატუსი აღარ იცვლება");
    }
    if (sub.status === status) return;
    if (!asAdmin && !isAllowedTransition(sub.status, status)) {
      const expected = nextFulfillmentStatus(sub.status);
      throw new CancelError(
        expected
          ? `შეკვეთა ახლა „${FULFILLMENT_LABEL[sub.status]}" ეტაპზეა. შემდეგი ნაბიჯი „${FULFILLMENT_LABEL[expected]}"-ია.`
          : `შეკვეთა უკვე „${FULFILLMENT_LABEL[sub.status]}" ეტაპზეა და სტატუსი აღარ იცვლება.`
      );
    }

    /* გაუქმების მოთხოვნაზე ამანათი არ უნდა გავიდეს. მყიდველს 9.1 მუხლი
       გაგზავნამდე გაუქმების უფლებას აძლევს: თუ ვენდორი მოთხოვნის შემდეგ
       მაინც გააგზავნიდა, მყიდველი ნივთს მიიღებდა, რომელიც აღარ სურს, ფულს
       კი ადმინი მაინც დაუბრუნებდა, ანუ ვენდორი ორივეს კარგავდა. ადმინს
       შეუძლია, რადგან ის მოთხოვნას ისედაც ხედავს. */
    if (status === "shipped" && sub.cancelRequested && !asAdmin) {
      throw new CancelError(
        "ამ შეკვეთაზე გაუქმება მოთხოვნილია და ადმინისტრატორის გადაწყვეტილებას ელოდება. ნუ გააგზავნით, სანამ პასუხს არ მიიღებთ."
      );
    }

    const now = Date.now();
    const update: Record<string, unknown> = { status, updatedAt: now };

    /* თარიღი ერთხელ იწერება. ხელახლა მონიშვნა (მაგალითად, „გაგზავნილიდან"
       ისევ „ჩაბარებულში" დაბრუნება) ათვლას თავიდან არ იწყებს, თორემ
       მომწიფებას უსასრულოდ გადადებ. */
    if (status === "delivered" && !sub.deliveredAt) {
      update.deliveredAt = now;
      /* ზუსტად ჩაბარებიდან 14 დღე და არა `min` არსებულთან. `min` იმ
         შემთხვევას ტეხდა, როცა ჩაბარება მიტანის ვადაზე გვიან ინიშნება:
         თანხა მაშინ მყიდველის დაბრუნების ვადის დახურვამდე მწიფდებოდა. */
      if (sub.payoutEligibleAt != null) {
        update.payoutEligibleAt = now + PAYOUT_HOLD_MS;
      }
    }

    /* იგივე წესი გაგზავნაზე, ოღონდ აქ ფული სხვა მხრიდან დგას: ამ თარიღზეა
       მიბმული SMS. `asAdmin` ერთნაბიჯიან წესს გვერდს უვლის, ანუ „ჩაბარებული
       → გაგზავნილი → ჩაბარებული" გადაყვანა მყიდველს იმავე შეტყობინებას
       ყოველ ჯერზე ახლიდან უგზავნიდა. */
    if (status === "shipped" && !sub.shippedAt) {
      update.shippedAt = now;
      firstShipment = true;
    }

    const orderSnap = await tx.get(orderRef);
    if (orderSnap.exists) {
      const order = orderSnap.data() as Order;
      customerUid = order.customerUid ?? null;
      customerEmail = order.customerEmail ?? "";
      customerPhone = order.customerPhone ?? "";
      linkCode = order.linkCode ?? null;
    }

    tx.update(subRef, update);
    written = {
      deliveredAt: (update.deliveredAt as number | undefined) ?? sub.deliveredAt ?? null,
      payoutEligibleAt:
        (update.payoutEligibleAt as number | undefined) ?? sub.payoutEligibleAt ?? null,
    };
  });

  /* სახელი ყველა სტატუსს სჭირდება; წაკითხვა ფულის ტრანზაქციას არ ეხება. */
  const shop = customerUid ? await shopNameForNotice(vendorId) : "";

  /* მყიდველს არ უნდა უწევდეს გვერდის ხელახლა გახსნა იმის გასაგებად, რომ
     ამანათი გზაშია.

     ოთხი სტატუსიდან SMS მხოლოდ „გაგზავნილს" მიდის და ეს არჩევანი განზრახაა.
     დანარჩენ სამზე მყიდველი არაფერს აკეთებს: „მიღებულია" გადახდისთანავე
     უკვე ითქვა, „დაადასტურა" შიდა ეტაპია, „ჩაბარებულად მოინიშნა" კი იმ
     წუთს ხდება, როცა ნივთი უკვე ხელშია. „გზაშია" ერთადერთია, რომელიც
     ადამიანის დღეს ცვლის: სწორედ მას შემდეგ იწყებს ის კურიერის ლოდინს.

     `firstShipment` და არა `status === "shipped"`: იხ. `shippedAt`. */
  if (customerUid) {
    const link = await ensureOrderLink(orderId, linkCode);
    const said: Record<typeof status, string> = {
      new: "შეკვეთა მიღებულია",
      confirmed: "მაღაზიამ შეკვეთა დაადასტურა",
      shipped: "შეკვეთა გზაშია",
      delivered: "შეკვეთა ჩაბარებულად მოინიშნა",
    };
    await notify([
      {
        uid: customerUid,
        // სტუმარმაც უნდა გაიგოს, რომ ამანათი გზაშია
        email: customerEmail,
        phone: customerPhone,
        type: "order.status",
        title: orderNoticeTitle(said[status], orderId),
        body: `${shop || "მაღაზია"}: ${
          status === "delivered"
            ? `დაბრუნება ${RETURN_DAYS} დღის განმავლობაში შეგიძლიათ მოითხოვოთ, კანონით დადგენილი გამონაკლისების გარდა.`
            : "დეტალები შეკვეთის გვერდზეა."
        }`,
        ...buyerLink(link),
        ...(firstShipment
          ? { sms: { event: "order_shipped" as const, orderId, shop, link } }
          : {}),
      },
    ]);
  }
  return written;
}

/**
 * მყიდველის დაბრუნების მოთხოვნა.
 *
 * მოთხოვნა და გატარება განზრახ ორი ნაბიჯია. გატარება ფულს ამოძრავებს
 * (`cancelWithRefund`): ბანკი მყიდველს თანხას აბრუნებს, და ეს მხოლოდ მაშინ
 * უნდა მოხდეს, როცა ნივთი ვენდორს უკვე დაუბრუნდა. ამის დამოწმება ადამიანის
 * საქმეა, ამიტომ მყიდველი მოთხოვნას ტოვებს და ადმინის რიგში დგება, ზუსტად
 * ისე, როგორც ვენდორის გაუქმების მოთხოვნა.
 *
 * ვადა სერვერზე მოწმდება და არა ინტერფეისში: ღილაკის დამალვა თავაზიანობაა,
 * ვადის დაცვა კი ვალდებულება. თარიღიც სერვერისაა, თორემ ათვლა მყიდველის
 * ბრაუზერის საათზე იდგებოდა.
 */
export async function requestReturn(
  orderId: string,
  vendorId: string,
  /** `null`: მოთხოვნა შეკვეთის პირადი ბმულიდან მოდის, და ის უკვე შემოწმდა */
  customerUid: string | null,
  reason: string
): Promise<void> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);
  /* ადმინის შეტყობინებისთვის. იგივე მიზეზი, რაც `applyPaymentResult`-ში:
     მხოლოდ მიზეზის ტექსტით ტესტის `[e2e]` ნიშანი წერილამდე ვერ აღწევდა. */
  let buyerName = "";

  await adminDb.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new CancelError("შეკვეთა ვერ მოიძებნა");

    const order = orderSnap.data() as Order;
    if (customerUid !== null && order.customerUid !== customerUid) {
      throw new CancelError("ეს შეკვეთა თქვენი არ არის");
    }
    if (order.paymentStatus !== "paid") {
      throw new CancelError("დაბრუნება მხოლოდ გადახდილ შეკვეთაზეა");
    }
    buyerName = order.customerName?.trim() ?? "";

    const subSnap = await tx.get(subRef);
    if (!subSnap.exists) throw new CancelError("ეს ნაწილი ვერ მოიძებნა");

    const sub = subSnap.data() as SubOrder;
    if (sub.status === "cancelled") {
      throw new CancelError("ეს ნაწილი უკვე გაუქმებულია");
    }
    if (sub.returnRequested) {
      throw new CancelError("მოთხოვნა უკვე გაგზავნილია და განხილვაშია");
    }
    /* გაუქმების მოთხოვნა და დაბრუნების მოთხოვნა ერთ ჩანაწერზე ერთად ადმინის
       რიგში ორ მწკრივად ჩადგებოდა და ერთი გატარება მეორეს უაზროდ
       დატოვებდა. */
    if (sub.cancelRequested) {
      throw new CancelError("ამ ნაწილზე გაუქმება უკვე მოთხოვნილია და განხილვაშია");
    }
    if (sub.status !== "delivered") {
      throw new CancelError(
        "დაბრუნება ჩაბარების შემდეგ ხდება. თუ შეკვეთა ჯერ არ ჩაბარებულა, დაგვირეკეთ."
      );
    }

    const now = Date.now();
    if (!isReturnWindowOpen(sub.deliveredAt, now)) {
      throw new CancelError(
        "14-დღიანი ვადა ამოიწურა. ნაკლის მქონე ნივთზე დაგვირეკეთ, ის ვადით არ იზღუდება."
      );
    }

    tx.update(subRef, {
      returnRequested: true,
      returnReason: reason,
      returnRequestedAt: now,
      rejectedRequest: null,
      /* წინა (უარყოფილი) მოთხოვნის დასტური ამ მოთხოვნას არ ეკუთვნის */
      returnConfirmation: null,
      returnOverride: null,
      updatedAt: now,
    });
  });

  const shop = await shopNameForNotice(vendorId);
  /* ადმინიც და ვენდორიც. ადმინი ატარებს, ვენდორი კი ნივთს ელოდება: თუ ის
     ამას ვერ იგებს, ბალანსი მოგვიანებით ახსნის გარეშე შემცირდება. */
  await notify([
    ...(await adminUids()).map((uid) => ({
      uid,
      type: "order.returnRequested" as const,
      title: orderNoticeTitle("დაბრუნების მოთხოვნა", orderId),
      /* სახელი სახელობით ბრუნვაში დგას და არა მოთხრობითში: `-მა`
         ხმოვანზე დამთავრებულ სახელს ამახინჯებს (იხ. AGENTS.md, SMS) */
      body: `${buyerName || "მყიდველი"}, ${shop || "მაღაზია"}: დაბრუნების მოთხოვნა. მიზეზი: ${reason}`,
      href: "/admin/orders",
    })),
    {
      uid: vendorId,
      type: "order.returnRequested" as const,
      title: orderNoticeTitle("მყიდველი ნივთს აბრუნებს", orderId),
      /* შედეგს არ ჰპირდება: ადმინს უარის თქმაც შეუძლია (j6-flows F9).
         იგივე ტექსტი, რაც ვენდორის ყვითელ ზოლზე. */
      body: `${buyerName || "მყიდველი"}: მიზეზი: ${reason}. დეტალები შეკვეთის მიმოწერაში შეთანხმდება. როცა ნივთი მოგივათ, პანელში დააჭირეთ „ნივთი დამიბრუნდა“.`,
      href: "/vendor/orders",
    },
  ]);
}

/** ნივთის მდგომარეობის შენიშვნის ჭერი: ადმინი მას რიგში კითხულობს */
const MAX_RETURN_NOTE = 500;

/**
 * მაღაზია ადასტურებს, რომ დაბრუნებული ნივთი მიიღო.
 *
 * ეს ჩანაწერია და არა ფული: თანხას ისევ ადმინი აბრუნებს (`assertReturnSettleable`).
 * მაღაზია ორიდან ერთს ირჩევს, `agree` ან `dispute` (იხ. `returnConfirmation`).
 * უთანხმოებაზე შენიშვნა სავალდებულოა: ეს მაღაზიის წერილობითი პასუხია
 * (გამყიდველის წესები 11.2), და დავისას ის მისი სიტყვით უნდა იყოს ჩაწერილი
 * და არა ადმინის. პასუხი ერთხელ იწერება და მერე აღარ იცვლება.
 */
export async function confirmReturnBySeller(
  orderId: string,
  vendorId: string,
  input: { verdict: "agree" | "dispute"; note: string }
): Promise<void> {
  const verdict = input.verdict === "dispute" ? "dispute" : "agree";
  const note = input.note.trim().slice(0, MAX_RETURN_NOTE);
  if (verdict === "dispute" && !note) {
    throw new CancelError(
      "დაწერეთ, რატომ არ ეთანხმებით: რა დაზიანდა ან რა აკლია. ეს თქვენი წერილობითი პასუხია, ადმინისტრაცია მის მიხედვით გადაწყვეტს."
    );
  }

  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);
  let buyerName = "";

  await adminDb.runTransaction(async (tx) => {
    buyerName = "";
    const [orderSnap, subSnap] = await Promise.all([tx.get(orderRef), tx.get(subRef)]);
    if (!orderSnap.exists || !subSnap.exists) {
      throw new CancelError("შეკვეთა ვერ მოიძებნა");
    }
    const sub = subSnap.data() as SubOrder;
    if (sub.status === "cancelled") {
      throw new CancelError("ეს შეკვეთა უკვე დახურულია.");
    }
    if (!sub.returnRequested) {
      throw new CancelError("ამ შეკვეთაზე დაბრუნების მოთხოვნა აღარ არის. განაახლეთ გვერდი.");
    }
    if (sub.returnConfirmation) {
      throw new CancelError("ნივთის მიღება უკვე დადასტურებულია.");
    }
    buyerName = (orderSnap.data() as Order).customerName?.trim() ?? "";
    const now = Date.now();
    tx.update(subRef, {
      returnConfirmation: { at: now, verdict, note },
      updatedAt: now,
    });
  });

  /* ადმინისთვის ეს ან სიგნალია, რომ თანხის დაბრუნება შეიძლება, ან დავა,
     რომელიც მან უნდა გადაწყვიტოს. მაღაზია და მყიდველი სახელით, როგორც
     ადმინის ყველა შეტყობინებაში (AGENTS.md). */
  const shop = await shopNameForNotice(vendorId);
  const who = `${shop || "მაღაზია"}, ${buyerName || "მყიდველი"}`;
  await notify(
    (await adminUids()).map((uid) => ({
      uid,
      type: "order.returnConfirmed" as const,
      title: orderNoticeTitle(
        verdict === "agree"
          ? "მაღაზიამ ნივთი მიიღო, დაბრუნებას ეთანხმება"
          : "მაღაზია დაბრუნებას არ ეთანხმება",
        orderId
      ),
      body:
        verdict === "agree"
          ? `${who}: ნივთი მიიღო და თანხის დაბრუნებას ეთანხმება${note ? `. შენიშვნა: ${note}` : ""}. თანხის დაბრუნება ახლა შეიძლება.`
          : `${who}: ნივთი მიიღო, მაგრამ არ ეთანხმება: ${note}. მიმოწერაში მოისმინეთ მყიდველიც და გადაწყვიტეთ.`,
      href: "/admin/orders",
    }))
  );
}

/**
 * ვენდორის გაუქმების მოთხოვნა.
 *
 * ადრე ეს კლიენტიდან პირდაპირ Firestore-ში იწერებოდა და წესები მხოლოდ სამ
 * ველს უშვებდნენ. ახლა API-ზე გადის იმავე მიზეზით, რის გამოც დაბრუნება:
 * მოთხოვნა ადმინს უნდა შეატყობინოს, კლიენტს კი სხვისი შეტყობინების ჩაწერის
 * უფლება არ აქვს და არც უნდა ჰქონდეს.
 */
export async function requestCancelBySeller(
  orderId: string,
  vendorId: string,
  reason: string
): Promise<void> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);

  let vendorName = "";
  /* მყიდველისთვის. ფოსტა და ბმული შეკვეთიდან, სტუმრის გამო. */
  let buyer: { uid: string; email: string; linkCode: string | null } | null = null;

  await adminDb.runTransaction(async (tx) => {
    buyer = null;
    const [orderSnap, snap] = await Promise.all([tx.get(orderRef), tx.get(subRef)]);
    if (!snap.exists || !orderSnap.exists) {
      throw new CancelError("ქვე-შეკვეთა ვერ მოიძებნა");
    }
    const order = orderSnap.data() as Order;

    const sub = snap.data() as SubOrder;
    if (sub.status === "cancelled") {
      throw new CancelError("ეს შეკვეთა უკვე გაუქმებულია");
    }
    if (sub.cancelRequested) {
      throw new CancelError("მოთხოვნა უკვე გაგზავნილია და ადმინისტრატორის განხილვას ელოდება");
    }

    const vendorSnap = await tx.get(
      adminDb.collection(COLLECTIONS.vendors).doc(vendorId)
    );
    vendorName = vendorSnap.exists
      ? ((vendorSnap.data() as Vendor).businessName ?? "")
      : "";

    const now = Date.now();
    tx.update(subRef, {
      cancelRequested: true,
      cancelReason: reason,
      cancelRequestedBy: "vendor",
      cancelRequestedAt: now,
      rejectedRequest: null,
      updatedAt: now,
    });

    // გადაუხდელ შეკვეთაზე მყიდველს დასაბრუნებელი არაფერი აქვს და არც ელის
    if (order.paymentStatus === "paid") {
      buyer = {
        uid: order.customerUid,
        email: order.customerEmail ?? "",
        linkCode: order.linkCode ?? null,
      };
    }
  });

  /* მყიდველი მაშინვე იგებს და არა ადმინის დადასტურების შემდეგ. ადრე მისი
     გაუქმების ღილაკი უბრალოდ ქრებოდა, ახსნის გარეშე (j6-flows F5).
     მაღაზიის გაუქმება ფაქტობრივად საბოლოოა: ადმინი ვენდორს გაგზავნას ვერ
     დააძალებს, ანუ ტექსტი შედეგს ასახელებს და არა „განხილვას". ვენდორის
     მიზეზი აქ არ წერია: ის ადმინისთვის იწერება (ფორმაზეც ასე აწერია) და
     შინაგანი ტექსტი მყიდველთან არ უნდა მოხვდეს. SMS არ მიდის: თანხის
     დაბრუნებისას გაუქმების SMS ისედაც გავა. */
  const target = buyer as { uid: string; email: string; linkCode: string | null } | null;
  await notify([
    ...(await adminUids()).map((uid) => ({
      uid,
      type: "order.cancelRequested" as const,
      title: orderNoticeTitle("გაუქმების მოთხოვნა", orderId),
      body: `${vendorName || "ვენდორი"}: ${reason}`,
      href: "/admin/orders",
    })),
    ...(target
      ? [
          {
            uid: target.uid,
            email: target.email,
            type: "order.cancelRequested" as const,
            title: orderNoticeTitle("მაღაზია ამ ნაწილს ვერ გამოგიგზავნით", orderId),
            body: `${vendorName ? `„${vendorName}" ` : "მაღაზია "}შეკვეთის თავის ნაწილს ვერ შეასრულებს. თანხა იმ ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ; დაბრუნებას ჩვეულებრივ ერთ სამუშაო დღეში ვიწყებთ.`,
            ...buyerLink(await ensureOrderLink(orderId, target.linkCode)),
          },
        ]
      : []),
  ]);
}

/**
 * მაღაზია საკუთარ გაუქმების მოთხოვნას ხსნის: გადაიფიქრა ან შეცდომით
 * გაგზავნა, და შეკვეთას მაინც გააგზავნის.
 *
 * ეს ვენდორის ხელშია და არა ადმინის: ადმინს მაღაზიის მოთხოვნაზე უარის
 * თქმა აღარ შეუძლია (`rejectSubOrderRequest`), რადგან ნივთს ის ვერ
 * გააჩენს. ბანკისთვის უკვე გაგზავნილ დაბრუნებაზე მოხსნა აღარ გადის:
 * ფული შეიძლება უკვე გზაშია.
 */
export async function withdrawCancelBySeller(
  orderId: string,
  vendorId: string
): Promise<void> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);

  let vendorName = "";
  let buyer: { uid: string; email: string; linkCode: string | null } | null = null;

  await adminDb.runTransaction(async (tx) => {
    buyer = null;
    const [orderSnap, subSnap, vendorSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(subRef),
      tx.get(adminDb.collection(COLLECTIONS.vendors).doc(vendorId)),
    ]);
    if (!orderSnap.exists || !subSnap.exists) {
      throw new CancelError("შეკვეთა ვერ მოიძებნა");
    }
    const order = orderSnap.data() as Order;
    const sub = subSnap.data() as SubOrder;

    if (sub.status === "cancelled") {
      throw new CancelError("შეკვეთა უკვე გაუქმდა. მოთხოვნის მოხსნა აღარ შეიძლება.");
    }
    if (!sub.cancelRequested || sub.cancelRequestedBy !== "vendor") {
      throw new CancelError("ამ შეკვეთაზე თქვენი გაუქმების მოთხოვნა აღარ არის. განაახლეთ გვერდი.");
    }
    if (sub.refundStartedAt) {
      throw new CancelError(
        "მყიდველს თანხის დაბრუნება უკვე დაიწყო, ამიტომ მოთხოვნის მოხსნა აღარ შეიძლება. დაგვიკავშირდით."
      );
    }

    vendorName = vendorSnap.exists
      ? ((vendorSnap.data() as Vendor).businessName ?? "")
      : "";

    const now = Date.now();
    tx.update(subRef, {
      cancelRequested: false,
      cancelReason: null,
      cancelRequestedBy: null,
      cancelRequestedAt: null,
      updatedAt: now,
    });

    if (order.paymentStatus === "paid") {
      buyer = {
        uid: order.customerUid,
        email: order.customerEmail ?? "",
        linkCode: order.linkCode ?? null,
      };
    }
  });

  /* მყიდველმა უკვე წაიკითხა „ვერ გამოგიგზავნით", ანუ ახლა საპირისპირო
     უნდა გაიგოს, თორემ ამანათი მოულოდნელად მოვა, ან თანხას დაელოდება. */
  const target = buyer as { uid: string; email: string; linkCode: string | null } | null;
  await notify([
    ...(await adminUids()).map((uid) => ({
      uid,
      type: "order.cancelRequested" as const,
      title: orderNoticeTitle("გაუქმების მოთხოვნა მოიხსნა", orderId),
      body: `${vendorName || "ვენდორი"} შეკვეთას მაინც გააგზავნის. რიგში გასატარებელი აღარაფერია.`,
      href: "/admin/orders",
    })),
    ...(target
      ? [
          {
            uid: target.uid,
            email: target.email,
            type: "order.status" as const,
            title: orderNoticeTitle("შეკვეთა გრძელდება", orderId),
            body: `${vendorName ? `„${vendorName}" ` : "მაღაზია "}შეკვეთას მაინც გამოგიგზავნით. თანხა არ ბრუნდება, რადგან ნივთს მიიღებთ.`,
            ...buyerLink(await ensureOrderLink(orderId, target.linkCode)),
          },
        ]
      : []),
  ]);
}

/**
 * მყიდველის გაუქმების მოთხოვნა, ამანათის გაგზავნამდე.
 *
 * წესების 9.1: სანამ მაღაზია ამანათს გასაგზავნად არ ჩააბარებს, მყიდველს
 * შეუძლია გაუქმება მოითხოვოს. აქამდე ამის ერთადერთი გზა ზარი იყო, თუმცა
 * კალათაში ეწერა „გაგზავნამდე გაუქმება უფასოა": დაპირება იყო, ღილაკი არა.
 *
 * მოთხოვნაა და არა გაუქმება, ვენდორის მოთხოვნის მსგავსად: ფულს ადმინის
 * დადასტურება აბრუნებს (`cancelWithRefund`). ერთი რიგი, ერთი წესი. მაგრამ
 * ვენდორი მაშინვე იგებს და ამანათს ვეღარ გააგზავნის (`setSubOrderStatus`),
 * თორემ მყიდველი ნივთსაც მიიღებდა, რომელიც აღარ სურს.
 */
export async function requestCancelByBuyer(
  orderId: string,
  vendorId: string,
  /** `null`: მოთხოვნა შეკვეთის პირადი ბმულიდან მოდის, და ის უკვე შემოწმდა */
  customerUid: string | null,
  reason: string
): Promise<void> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);
  // ადმინის შეტყობინებისთვის, იგივე მიზეზით, რაც `requestReturn`-ში
  let buyerName = "";

  await adminDb.runTransaction(async (tx) => {
    buyerName = "";
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new CancelError("შეკვეთა ვერ მოიძებნა");

    const order = orderSnap.data() as Order;
    if (customerUid !== null && order.customerUid !== customerUid) {
      throw new CancelError("ეს შეკვეთა თქვენი არ არის");
    }
    if (order.paymentStatus !== "paid") {
      throw new CancelError("შეკვეთა გადახდილი არ არის, ანუ გასაუქმებელი არაფერია.");
    }
    buyerName = order.customerName?.trim() ?? "";

    const subSnap = await tx.get(subRef);
    if (!subSnap.exists) throw new CancelError("ეს ნაწილი ვერ მოიძებნა");

    const sub = subSnap.data() as SubOrder;
    if (sub.status === "cancelled") {
      throw new CancelError("ეს ნაწილი უკვე გაუქმებულია");
    }
    if (sub.cancelRequested || sub.returnRequested) {
      throw new CancelError("მოთხოვნა უკვე გაგზავნილია და განხილვაშია");
    }
    if (sub.status === "shipped" || sub.status === "delivered") {
      throw new CancelError(
        "ამანათი უკვე გზაშია, ამიტომ გაუქმება აღარ შეიძლება. როცა მიიღებთ, ნივთის დაბრუნება 14 დღის განმავლობაში შეგიძლიათ."
      );
    }

    const now = Date.now();
    tx.update(subRef, {
      cancelRequested: true,
      cancelReason: reason,
      cancelRequestedBy: "buyer",
      cancelRequestedAt: now,
      rejectedRequest: null,
      updatedAt: now,
    });
  });

  /* ვენდორს ერთი რამ უნდა ეწეროს: ნუ გააგზავნის. ადმინს კი ის, ვინ ითხოვს,
     რადგან სწორედ მას უწევს თანხის დაბრუნება. */
  await notify([
    ...(await adminUids()).map((uid) => ({
      uid,
      type: "order.cancelRequested" as const,
      title: orderNoticeTitle("მყიდველი გაუქმებას ითხოვს", orderId),
      body: buyerName ? `${buyerName}: ${reason}` : `მყიდველი: ${reason}`,
      href: "/admin/orders",
    })),
    {
      uid: vendorId,
      type: "order.cancelRequested" as const,
      title: orderNoticeTitle("მყიდველი გაუქმებას ითხოვს", orderId),
      body: `${buyerName || "მყიდველი"}: მიზეზი: ${reason}. ნუ გააგზავნით, სანამ ადმინისტრატორი არ გადაწყვეტს.`,
      href: "/vendor/orders",
    },
  ]);
}

/**
 * ქვე-შეკვეთის გაუქმება ან დაბრუნება. მხოლოდ ადმინიდან, და მხოლოდ
 * `cancelWithRefund`-ის გავლით (`src/lib/server/refunds.ts`).
 *
 * რატომ არა ვენდორიდან: გადახდის მომენტში ვენდორის `pendingBalance` უკვე
 * გაიზარდა და მყიდველმა ფული უკვე გადაიხადა. გაუქმება ნიშნავს, რომ ორივე
 * უკან უნდა წავიდეს, და ეს ადმინის გადაწყვეტილებაა.
 *
 * ეს ფუნქცია ბანკს არ ეხება: ფულის დაბრუნება მას უკვე გატარებული
 * მოსდის (`refund`) და ის მხოლოდ ჩაწერს. ბანკის კოდი აქ რომ ყოფილიყო,
 * `bog.ts` და ეს ფაილი ერთმანეთს წრიულად შემოიტანდნენ.
 *
 * ერთ ტრანზაქციაში ყველაფერი: მარაგი უკან, ბალანსი უკან, სტატუსი
 * გაუქმებული, და რა დაუბრუნდა მყიდველს.
 *
 * ორი წესი სერვერზეა და არა მხოლოდ ფანჯარაში, რადგან ღილაკი ბარიერი არ
 * არის:
 *
 * 1. **გადახდილი შეკვეთა დაბრუნების ჩანაწერის გარეშე არ უქმდება.** ადრე
 *    გაუქმება ბალანსს აკლებდა და მყიდველს „ფული ბრუნდება"-ს სწერდა,
 *    ფულს კი არავინ აბრუნებდა, თუ ადმინს ბანკში შესვლა დაავიწყდებოდა.
 * 2. **დაბრუნება ნივთის დაბრუნებამდე არ ტარდება:** მაღაზიამ პანელიდან უნდა
 *    დაადასტუროს (`returnConfirmation`), ან ადმინმა მიზეზით გადაწყვიტოს
 *    (`returnOverride`).
 *    სხვაგვარად მყიდველი თანხასაც იღებდა და ნივთსაც იტოვებდა.
 * 3. **მოთხოვნის გარეშე არაფერი უქმდება** (`assertOpenRequest`).
 */
export async function cancelSubOrder(
  orderId: string,
  vendorId: string,
  options: {
    reason?: string;
    /** რა დაუბრუნდა მყიდველს. გადახდილ შეკვეთაზე სავალდებულოა. */
    refund?: SubOrderRefund | null;
    /**
     * ადმინი თანხას მაღაზიის დასტურის გარეშე აბრუნებს, მიზეზით. მხოლოდ
     * დაბრუნებაზე და მხოლოდ მაშინ, თუ მაღაზიას ჯერ არ დაუდასტურებია.
     */
    returnOverride?: { by: string; reason: string } | null;
  } = {}
): Promise<void> {
  const { reason, refund = null, returnOverride = null } = options;
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);

  let cancelled: {
    customerUid: string;
    buyerName: string;
    allCancelled: boolean;
    /** რამდენი დაუბრუნდა. ნული, თუ შეკვეთა გადახდილი არ იყო. */
    refunded: number;
    /** ვენდორის რა წილი ჩაიწერა ვალად: თანხა მას უკვე გადარიცხული ჰქონდა */
    debt: number;
    /* ფოსტა და ნომერი შეკვეთიდან და არა ანგარიშიდან, სტუმრის გამო: მას
       `users/{uid}` დოკუმენტი არ აქვს. ეს ველები აქ თავიდან არ იყო და
       სტუმარი გაუქმებას საერთოდ ვერ იგებდა: არც წერილი და არც ზარი.
       სწორედ ის ადამიანი რჩებოდა უცნობში, ვინც ფული უკვე გადაიხადა. */
    email: string;
    phone: string;
    linkCode: string | null;
    /** მყიდველის დაბრუნება და არა გაუქმება: ტექსტები და მარაგი განსხვავდება */
    isReturn: boolean;
  } | null = null;

  await adminDb.runTransaction(async (tx) => {
    cancelled = null;

    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new CancelError("შეკვეთა ვერ მოიძებნა");

    const subSnap = await tx.get(subRef);
    if (!subSnap.exists) throw new CancelError("ქვე-შეკვეთა ვერ მოიძებნა");

    const order = orderSnap.data() as Order;
    const sub = subSnap.data() as SubOrder;

    if (sub.status === "cancelled") {
      throw new CancelError("ეს შეკვეთა უკვე გაუქმებულია");
    }
    assertOpenRequest(sub);
    assertReturnSettleable(sub, returnOverride);

    const paid = order.paymentStatus === "paid";
    const owed = sub.itemsTotal + sub.deliveryFee;
    if (paid && owed > 0) {
      if (!refund) {
        throw new CancelError("გადახდილი შეკვეთა თანხის დაბრუნების გარეშე ვერ გაუქმდება.");
      }
      if (Math.round(refund.amount * 100) !== Math.round(owed * 100)) {
        throw new CancelError(
          `დაბრუნებული თანხა (${gel(refund.amount)}) არ ემთხვევა ამ მაღაზიის წილს (${gel(owed)}).`
        );
      }
    }

    const allSubs = (
      await tx.get(orderRef.collection(COLLECTIONS.subOrders))
    ).docs.map((d) => d.data() as SubOrder);

    /* გაუქმებაზე ნივთი არსად წასულა, ანუ მარაგში ბრუნდება. დაბრუნებაზე
       კი ის მყიდველთან იყო და შეიძლება დაზიანებული დაბრუნდეს: ცოცხალ
       ტესტზე (20.10.2026) „ნივთი დაზიანებული იყო" მიზეზით დაბრუნებული
       ნივთი საიტზე ისევ გასაყიდად დადგა. ამიტომ დაბრუნებაზე მარაგი არ
       იცვლება, ვენდორი კი, თუ ნივთი ისევ გასაყიდია, მას თავად ზრდის. */
    const restore = sub.returnRequested ? [] : await planStockRestore(tx, [sub]);
    const vendorRef = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
    /* ბალანსი ან ვალი წერამდე იკითხება, რომ ახალი ჯამი აქ დავითვალოთ
       (იხ. `money`). გადაუხდელ შეკვეთაზე ფულის ველი არ იცვლება. */
    const vendor = paid
      ? ((await tx.get(vendorRef)).data() as Vendor | undefined)
      : undefined;
    const now = Date.now();

    writeStock(tx, restore, now);
    cancelSub(tx, subRef, now, {
      cancelRequested: false,
      ...(reason ? { cancelReason: reason } : {}),
      ...(paid && refund ? { refund } : {}),
      ...(sub.returnRequested ? { returnReceivedAt: now } : {}),
      /* გამონაკლისი ჩანაწერზე რჩება: ვინ, რატომ, როდის */
      ...(sub.returnRequested && sub.returnConfirmation?.verdict !== "agree" && returnOverride
        ? { returnOverride: { ...returnOverride, at: now } }
        : {}),
    });

    /* ბალანსი მხოლოდ მაშინ იცვლება, თუ გადახდისას გაიზარდა.
       გადაუხდელ შეკვეთაზე იქ არაფერი დამატებულა.

       ორი სხვადასხვა შემთხვევაა და ერთი და იგივე ჩამოჭრა ორივეზე ორმაგი
       ჩამოჭრა იქნებოდა:

       თანხა ჯერ ვენდორთან არ არის: ის ბალანსში დევს და იქიდან იკლებს.

       თანხა უკვე გადარიცხულია: ბალანსი მაშინვე შემცირდა, ანუ იქ ჩამოსაჭრელი
       აღარაფერია. ფული ვენდორის ანგარიშზეა, მყიდველს კი ჩვენ ვუბრუნებთ,
       ამიტომ სხვაობა ვალად იწერება და მომდევნო გადარიცხვას გამოაკლდება
       (ვენდორის წესები, 11.6). ადრე ასეთ გაუქმებაზე კოდი უბრალოდ უარს
       ამბობდა და ადმინს „ხელით მოაგვარეთ" ეუბნებოდა. */
    /* მაღაზიის ინიციატივით გაუქმებული შეკვეთები ითვლება: ვენდორის წესების
       15.1 სისტემატურ გაუქმებას შეჩერების საფუძვლად ასახელებს, და ადმინს
       ამისთვის რიცხვი სჭირდება და არა მეხსიერება. */
    const byVendor = sub.cancelRequested && sub.cancelRequestedBy === "vendor";
    if (paid || byVendor) {
      tx.update(vendorRef, {
        ...(!paid
          ? {}
          : sub.paidOutAt !== null
            ? { payoutDebt: money((vendor?.payoutDebt ?? 0) + sub.vendorEarnings) }
            : {
                pendingBalance: money(
                  (vendor?.pendingBalance ?? 0) - sub.vendorEarnings
                ),
              }),
        ...(byVendor ? { cancelCount: FieldValue.increment(1) } : {}),
        updatedAt: now,
      });
    }

    /* თუ შეკვეთაში სხვა ვენდორი აღარ დარჩა, მთელი თანხა ბრუნდება და
       შეკვეთა `refunded` ხდება. თუ დარჩა, შეკვეთა გადახდილი რჩება:
       მყიდველი დანარჩენ ნივთებს მაინც იღებს. */
    const stillActive = allSubs.some(
      (other) => other.vendorId !== vendorId && other.status !== "cancelled"
    );
    /* რამდენი დაუბრუნდა მყიდველს, შეკვეთაზე დაგროვებით. ყოველ გადახდილ
       გაუქმებაზე, ბოლო მაღაზიის ჩათვლითაც: ასე ველი ყოველთვის სიმართლეს
       ამბობს და ბრუნვის ფორმულას გამონაკლისი არ სჭირდება. ადრე ნაწილობრივი
       დაბრუნება შეკვეთაზე არსად ჩანდა და ადმინის ბრუნვაში რჩებოდა. */
    const refundedTotal =
      paid && refund
        ? { refundedAmount: money((order.refundedAmount ?? 0) + refund.amount) }
        : {};
    if (paid && !stillActive) {
      writePaymentStatus(
        tx,
        orderRef,
        allSubs.map((other) => other.vendorId),
        "refunded",
        now,
        refundedTotal
      );
    } else {
      tx.update(orderRef, { updatedAt: now, ...refundedTotal });
    }

    cancelled = {
      customerUid: order.customerUid,
      buyerName: order.customerName?.trim() ?? "",
      allCancelled: !stillActive,
      refunded: paid ? owed : 0,
      debt: paid && sub.paidOutAt !== null ? sub.vendorEarnings : 0,
      email: order.customerEmail ?? "",
      phone: order.customerPhone ?? "",
      linkCode: order.linkCode ?? null,
      isReturn: Boolean(sub.returnRequested),
    };
  });

  const shop = cancelled ? await shopNameForNotice(vendorId) : "";

  /* ორივე მხარეს ეუბნება, რაც მოხდა. მყიდველისთვის ეს ფულის ამბავია, ანუ
     თანხაც წერია: „გაუქმდა" და „დაგიბრუნდებათ 105 ლარი" ერთი და იგივე
     წინადადება არ არის. ბარათზე თანხა მაშინვე არ ჩნდება და ესეც წერია,
     თორემ მეორე დღეს მყიდველი ფიქრობს, რომ არაფერი დაბრუნებულა.

     SMS-ში კი ციფრი არ დგას და ეს განზრახაა: მყიდველი ამანათს ელოდება,
     რომელიც აღარ მოვა, და ერთადერთი, რაც წუთებში უნდა იცოდეს, არის რომ
     ფული ბრუნდება. ზუსტი თანხა ზარშიც წერია და წერილშიც, სადაც ადგილიც
     არის და კონტექსტიც.

     გადაუხდელ შეკვეთაზე ფული არ მოძრაობს, ანუ არც „თანხა ბრუნდება" უნდა
     ეწეროს და არც ფასიანი SMS უნდა წავიდეს: ორივე ტყუილი იქნებოდა.

     გამეორება არ ემუქრება: ტრანზაქცია უკვე გაუქმებულ ქვე-შეკვეთაზე
     შეცდომას აგდებს, ანუ მეორე დაწკაპუნება აქამდე ვერ აღწევს. */
  if (cancelled) {
    const { customerUid, buyerName, allCancelled, refunded, debt, email, phone, linkCode, isReturn } = cancelled;
    /* დაბრუნება ტექნიკურად გაუქმებით იხურება, მაგრამ მყიდველს და ვენდორს
       „გაუქმდა" არ უნდა ეწეროს: ცოცხალ ტესტზე ნივთი დაბრუნდა, SMS-ში,
       წერილსა და გვერდზე კი „გაუქმდა" ეწერა. */
    const title = orderNoticeTitle(
      isReturn
        ? "დაბრუნება დადასტურდა"
        : allCancelled
          ? "შეკვეთა გაუქმდა"
          : "შეკვეთის ნაწილი გაუქმდა",
      orderId
    );
    const link = buyerLink(await ensureOrderLink(orderId, linkCode));
    await notify([
      refunded > 0
        ? {
            uid: customerUid,
            email,
            phone,
            type: "order.cancelled" as const,
            title,
            body: `${shop || "მაღაზია"}: ${gel(refunded)} ბრუნდება იმ ბარათზე, საიდანაც გადაიხადეთ. ბარათზე თანხა ბანკის მიხედვით რამდენიმე სამუშაო დღეში გამოჩნდება.`,
            ...link,
            sms: isReturn
              ? { event: "return_refunded" as const, orderId, shop }
              : { event: "order_cancelled" as const, orderId, shop },
          }
        : {
            uid: customerUid,
            email,
            type: "order.cancelled" as const,
            title,
            body: `${shop || "მაღაზია"}: შეკვეთა გადახდილი არ იყო, ამიტომ ბარათიდან არაფერი ჩამოგეჭრათ.`,
            ...link,
          },
      {
        uid: vendorId,
        type: "order.cancelled" as const,
        title: orderNoticeTitle(isReturn ? "დაბრუნება დასრულდა" : "შეკვეთა გაუქმდა", orderId),
        /* ვალი სიტყვებით: ბალანსი ამ დროს არ იცვლება (თანხა უკვე
           გადარიცხული იყო), ანუ „ბალანსი შესწორდა" ტყუილი იქნებოდა, და
           ვენდორი შემდეგ გადარიცხვაზე ნაკლებ თანხას მიზეზის გარეშე ნახავდა.
           დაბრუნებაზე მარაგი არ იცვლება (იხ. ტრანზაქცია), ამიტომ ვენდორს
           ეწერება, რომ გასაყიდ ნივთს მარაგში თავად აბრუნებს. */
        body: `${buyerName || "მყიდველი"}: ${reason ? `მიზეზი: ${reason}. ` : ""}${
          isReturn
            ? "მყიდველს თანხა დაუბრუნდა. თუ ნივთი ისევ გასაყიდია, მარაგი თავად გაზარდეთ. "
            : "მარაგი დაბრუნდა. "
        }${
          debt > 0
            ? `ამ შეკვეთის ${gel(debt)} უკვე გადარიცხული გქონდათ, ამიტომ ის დავალიანებად ჩაიწერა და მომდევნო გადარიცხვას გამოაკლდება.`
            : refunded > 0
              ? "ბალანსი შესწორდა."
              : ""
        }`.trim(),
        href: "/vendor/orders",
      },
    ]);
  }
}

/**
 * გაუქმების ან დაბრუნების მოთხოვნის უარყოფა. მხოლოდ ადმინიდან.
 *
 * აქამდე რიგში მხოლოდ „დადასტურება" იყო: უსაფუძვლო მოთხოვნა (გახსნილი ჰიგიენური
 * ნივთის უმიზეზო დაბრუნება, გამოყენებული ნივთი, ვენდორის დაუსაბუთებელი
 * გაუქმება) რიგში სამუდამოდ რჩებოდა, მყიდველი პასუხს ვერ იღებდა, ვენდორს
 * კი გაგზავნა ებლოკებოდა (`setSubOrderStatus`).
 *
 * ფული არ მოძრაობს: მოთხოვნა იხურება და მიზეზი ჩანაწერზე რჩება
 * (`rejectedRequest`), რომ მყიდველმაც და ვენდორმაც გვერდზე დაინახონ და არა
 * მხოლოდ შეტყობინებაში. ახალი მოთხოვნა ამ ჩანაწერს ასუფთავებს.
 *
 * **ბანკისთვის უკვე გაგზავნილ დაბრუნებაზე უარი არ შეიძლება.** თუ
 * `refundStartedAt` წერია, ფული შეიძლება უკვე გზაშია, და უარი რიგიდან
 * ამოიღებდა ერთადერთ ჩანაწერს, რომელიც ამას ამბობს.
 */
export async function rejectSubOrderRequest(
  orderId: string,
  vendorId: string,
  reason: string
): Promise<void> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);

  let outcome: {
    kind: "cancel" | "return";
    by: "vendor" | "buyer";
    customerUid: string;
    buyerName: string;
    email: string;
    phone: string;
    linkCode: string | null;
    itemAtShop: boolean;
  } | null = null;

  await adminDb.runTransaction(async (tx) => {
    outcome = null;
    const [orderSnap, subSnap] = await Promise.all([tx.get(orderRef), tx.get(subRef)]);
    if (!orderSnap.exists || !subSnap.exists) {
      throw new CancelError("შეკვეთა ვერ მოიძებნა");
    }
    const order = orderSnap.data() as Order;
    const sub = subSnap.data() as SubOrder;

    if (sub.status === "cancelled") {
      throw new CancelError("ეს შეკვეთა უკვე გაუქმებულია, უარის თქმა აღარ შეიძლება.");
    }
    if (sub.refundStartedAt) {
      throw new CancelError(
        "ამ შეკვეთის დაბრუნება ბანკს უკვე გაეგზავნა. ჯერ შეამოწმეთ manager.bog.ge-ზე: თუ თანხა დაბრუნდა, გაატარეთ გაუქმება."
      );
    }
    const kind = sub.returnRequested ? "return" : sub.cancelRequested ? "cancel" : null;
    if (!kind) {
      throw new CancelError("ამ შეკვეთაზე მოთხოვნა აღარ არის. განაახლეთ გვერდი.");
    }
    const by = kind === "return" || sub.cancelRequestedBy === "buyer" ? "buyer" : "vendor";
    /* მაღაზიის გაუქმებაზე უარი აზრს მოკლებულია: ადმინი ვენდორს გაგზავნას
       ვერ დააძალებს, და თუ ნივთი აღარ აქვს, უარი მხოლოდ მყიდველის ფულს
       აყოვნებს. ბოროტად გამოყენების ბერკეტი გაფრთხილება და შეჩერებაა
       (ვენდორის წესები 15.1), რისთვისაც `cancelCount` ითვლება. თუ ვენდორი
       გადაიფიქრებს, მოთხოვნას თავად მოხსნის (`withdrawCancelBySeller`). */
    if (by === "vendor") {
      throw new CancelError(
        "მაღაზიის გაუქმების მოთხოვნაზე უარი არ ითქმება: ნივთის გაგზავნას ვერ დავაძალებთ. თუ მაღაზია გადაიფიქრებს, მოთხოვნას პანელიდან თავად მოხსნის."
      );
    }

    const now = Date.now();
    tx.update(subRef, {
      cancelRequested: false,
      returnRequested: false,
      rejectedRequest: { kind, by, reason, at: now },
      updatedAt: now,
    });

    outcome = {
      kind,
      by,
      customerUid: order.customerUid,
      buyerName: order.customerName?.trim() ?? "",
      email: order.customerEmail ?? "",
      phone: order.customerPhone ?? "",
      linkCode: order.linkCode ?? null,
      /* მაღაზიამ ნივთი უკვე მიიღო: უარი ნიშნავს, რომ ის მყიდველს უკან
         უნდა წავიდეს, და ტექსტმა „ნივთი მყიდველთან რჩება" აღარ უნდა თქვას */
      itemAtShop: kind === "return" && Boolean(sub.returnConfirmation),
    };
  });

  if (!outcome) return;
  const { kind, by, customerUid, buyerName, email, phone, linkCode, itemAtShop } = outcome as {
    kind: "cancel" | "return";
    by: "vendor" | "buyer";
    customerUid: string;
    buyerName: string;
    email: string;
    phone: string;
    linkCode: string | null;
    itemAtShop: boolean;
  };

  /* მყიდველს SMS-იც მიდის, ბმულით, სადაც მიზეზი წერია. ფოსტა შეკვეთისას
     არასავალდებულოა, და მის გარეშე მყიდველი უარს ვერ გაიგებდა: თანხას
     დაელოდებოდა, რომელიც არ მოვა (ცოცხალი ტესტი, 20.10.2026). უარი
     იშვიათია, ანუ ხარჯი უმნიშვნელოა. ვენდორს SMS არ სჭირდება: მისი
     შემდეგი ნაბიჯი პანელშია. */
  const shop = await shopNameForNotice(vendorId);
  const linkCodeForBuyer = by === "buyer" ? await ensureOrderLink(orderId, linkCode) : null;
  const subject = kind === "return" ? "დაბრუნების მოთხოვნა" : "გაუქმების მოთხოვნა";
  await notify([
    ...(by === "buyer"
      ? [
          {
            uid: customerUid,
            email,
            phone,
            type: "order.requestRejected" as const,
            title: orderNoticeTitle(`${subject} არ დაკმაყოფილდა`, orderId),
            body: `${shop || "მაღაზია"}: მიზეზი: ${reason}.${
              itemAtShop ? " ნივთი მაღაზიიდან დაგიბრუნდებათ, ისე როგორც შეთანხმდით." : ""
            } კითხვა თუ გაქვთ, დაგვირეკეთ: ${COMPANY.phone}.`,
            ...buyerLink(linkCodeForBuyer),
            sms: { event: "request_rejected" as const, orderId, shop, link: linkCodeForBuyer },
          },
        ]
      : []),
    {
      uid: vendorId,
      type: "order.requestRejected" as const,
      title: orderNoticeTitle(by === "buyer" ? `მყიდველის ${subject} არ დაკმაყოფილდა` : `${subject} არ დაკმაყოფილდა`, orderId),
      body: `${buyerName || "მყიდველი"}: ${
        by === "vendor"
          ? `მიზეზი: ${reason}. შეკვეთა უნდა შესრულდეს: დაადასტურეთ და გააგზავნეთ.`
          : kind === "cancel"
            ? `მიზეზი: ${reason}. შეკვეთა ჩვეულებრივ გააგრძელეთ: დაადასტურეთ და გააგზავნეთ.`
            : itemAtShop
              ? `მიზეზი: ${reason}. ნივთი მყიდველს უკან უნდა გაუგზავნოთ, ისე როგორც შეთანხმდით. ბალანსი არ იცვლება.`
              : `მიზეზი: ${reason}. ნივთი მყიდველთან რჩება, ბალანსი არ იცვლება.`
      }`,
      href: "/vendor/orders",
    },
  ]);
}
