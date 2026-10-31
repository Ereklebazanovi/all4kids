import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { BogError, refundBogPayment } from "@/lib/server/bog";
import {
  assertOpenRequest,
  assertReturnSettleable,
  CancelError,
  cancelSubOrder,
} from "@/lib/server/orders";
import type { Order, SubOrder, SubOrderRefund } from "@/types";

/* ==========================================================================
   გაუქმება ფულით: ბანკი ჯერ, ჩვენი ჩანაწერი მერე.

   აქამდე ადმინი ღილაკს აჭერდა, სისტემა ბალანსს ასწორებდა და მყიდველს
   „ფული ბრუნდება"-ს სწერდა, თავად ფული კი manager.bog.ge-ზე ხელით უნდა
   დაებრუნებინა. ორი ცალკე ნაბიჯი, რომელთა შორის არაფერი იცავდა: ერთი
   დავიწყებული შესვლა ბანკში, და მყიდველი ფულს ვერასდროს იღებდა, ან ორჯერ
   დაბრუნებული თანხა, და ზარალს პლატფორმა იხდიდა. ახლა ორივე ერთი დაჭერაა.

   **რიგი: ჯერ ბანკი, მერე ტრანზაქცია.** პირიქით რომ ყოფილიყო და ბანკს
   უარი ეთქვა, სისტემაში შეკვეთა გაუქმებული იქნებოდა, ბალანსი შემცირებული,
   მყიდველს კი ფული არ დაუბრუნდებოდა, და რიგიდან ჩანაწერი გაქრებოდა, ანუ
   ხელახლა ცდის ადგილიც აღარ დარჩებოდა. ახლა ბანკის უარი არაფერს ცვლის:
   ჩანაწერი რიგში რჩება და ადმინი შეცდომას ფანჯარაში ხედავს.

   ბანკმა დააბრუნა, ჩვენი ტრანზაქცია კი ჩავარდა? ჩანაწერი რიგში რჩება,
   ადმინი ხელახლა აჭერს, და ბანკი იმავე გასაღებზე (`refundIdempotencyKey`)
   ფულს მეორედ აღარ აბრუნებს. სწორედ ამისთვის იწერება `refundStartedAt`
   ბანკის მოთხოვნამდე: ის ამბობს, რომ შემდეგი ცდა განმეორებაა.

   **ხელით დაბრუნება რჩება, როგორც გამოსავალი და არა როგორც ჩვეულება.**
   ბანკი ნაწილობრივ დაბრუნებას ყველა მეთოდზე არ აკეთებს (BOG-ით
   ავტორიზაცია, განვადება), და ბანკი შეიძლება დროებით მიუწვდომელი იყოს.
   მაშინ ადმინი თანხას manager.bog.ge-ზე აბრუნებს და აქ „ხელით
   დავაბრუნე"-ს ნიშნავს: ჩანაწერი მაინც იწერება, ოღონდ `manual`-ით.
   ========================================================================== */

/**
 * რამდენ ხანს ითვლება განმეორებით ცდად ბანკისთვის უკვე გაგზავნილი
 * დაბრუნება.
 *
 * ბანკი გასაღებს სამუდამოდ არ ინახავს, მისი ვადა კი დოკუმენტაციაში არ
 * წერია. ამ ვადის შემდეგ იგივე გასაღები ახალ დაბრუნებად შეიძლება
 * ჩაითვალოს, ანუ ფული მეორედ წავიდეს. ამიტომ დღის შემდეგ ავტომატური
 * ცდა ჩერდება და ადმინი ჯერ ბანკში ამოწმებს, რა მოხდა.
 */
const RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function cancelWithRefund(input: {
  orderId: string;
  vendorId: string;
  reason?: string;
  /** ადმინმა თანხა manager.bog.ge-ზე თავად დააბრუნა */
  manualRefund?: boolean;
  /**
   * ადმინი დაბრუნების თანხას მაღაზიის დასტურის გარეშე აბრუნებს: ვინ და
   * რატომ. ჩვეულებრივ საჭირო არ არის, მაღაზია ნივთის მიღებას პანელიდან
   * ადასტურებს (`confirmReturnBySeller`).
   */
  returnOverride?: { by: string; reason: string } | null;
}): Promise<SubOrderRefund | null> {
  const { orderId, vendorId, reason, manualRefund = false, returnOverride = null } = input;
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);

  /* ბანკამდე იგივე შემოწმებები, რასაც ტრანზაქცია გააკეთებს: ფული უკან
     აღარ ბრუნდება, ანუ ის, რაც ტრანზაქციამ მერე უარყოს, ბანკში არ უნდა
     წავიდეს. */
  const [orderSnap, subSnap] = await Promise.all([orderRef.get(), subRef.get()]);
  if (!orderSnap.exists) throw new CancelError("შეკვეთა ვერ მოიძებნა");
  if (!subSnap.exists) throw new CancelError("ქვე-შეკვეთა ვერ მოიძებნა");
  const order = orderSnap.data() as Order;
  const sub = subSnap.data() as SubOrder;

  if (sub.status === "cancelled") {
    throw new CancelError("ეს შეკვეთა უკვე გაუქმებულია");
  }
  assertOpenRequest(sub);
  assertReturnSettleable(sub, returnOverride);

  const amount = sub.itemsTotal + sub.deliveryFee;
  if (order.paymentStatus !== "paid" || amount <= 0) {
    await cancelSubOrder(orderId, vendorId, { reason, refund: null, returnOverride });
    return null;
  }

  let refund: SubOrderRefund;
  if (manualRefund) {
    refund = { amount, method: "manual", at: Date.now(), actionId: null };
  } else if (!order.bogOrderId) {
    /* ბანკის id არ აქვს: ან სატესტო გადახდაა, ან ბანკის ჩართვამდე
       შექმნილი შეკვეთა. პირველზე ფული არ ყოფილა, მეორეზე კი ავტომატური
       დაბრუნება ვერ იცის, სად დააბრუნოს. */
    if (process.env.PAYMENT_TEST_MODE !== "true") {
      throw new CancelError(
        "ეს შეკვეთა ბანკთან კავშირის გარეშე გადაიხადა, ამიტომ ავტომატურად ვერ დაბრუნდება. დააბრუნეთ თანხა manager.bog.ge-ზე და მონიშნეთ „ხელით დავაბრუნე“."
      );
    }
    refund = { amount, method: "test", at: Date.now(), actionId: null };
  } else {
    /* განმეორებაა თუ არა, ზემოთ წაკითხული ჩანაწერიდან ჩანს. თავად
       `refundStartedAt` კი მხოლოდ გეგმის თანხმობის შემდეგ, ბანკის
       მოთხოვნამდე იწერება (`beforeSend`): უარყოფილი გეგმა ბანკამდე არ
       მიდის და კვალიც არ უნდა დატოვოს. ორი ერთდროული დაჭერა მაინც ერთ
       გასაღებს აგზავნის, ანუ ფული ერთხელ ბრუნდება. */
    const retry = (sub.refundStartedAt ?? null) !== null;
    const { actionId } = await refundBogPayment({
      bogOrderId: order.bogOrderId,
      orderId,
      vendorId,
      amount,
      orderTotal: order.totalAmount,
      retry,
      beforeSend: () => markRefundStarted(subRef),
    }).catch((error: unknown) => {
      /* `CancelError` `markRefundStarted`-იდან მოდის (მოთხოვნა ამასობაში
         დაიხურა, ან ვადა გავიდა): ბანკამდე არაფერი წასულა და ეს ქსელის
         შეცდომად არ უნდა ითარგმნოს. */
      if (error instanceof BogError || error instanceof CancelError) throw error;
      /* ტაიმაუტი ან ქსელი: არ ვიცით, მიიღო თუ არა ბანკმა. ხელახალი ცდა
         ამას ასწორებს და უსაფრთხოა, რადგან გასაღები იგივეა. ადმინს
         სწორედ ეს უნდა ეწეროს, თორემ „ხელით"-ს აირჩევს და ფული ორჯერ
         წავა. */
      console.error("BOG_REFUND_UNREACHABLE", orderId, vendorId, error);
      throw new BogError(
        "ბანკმა დროულად არ უპასუხა. სცადეთ ხელახლა: თანხა მეორედ არ დაბრუნდება. ხელით ნუ დააბრუნებთ, სანამ manager.bog.ge-ზე არ შეამოწმებთ."
      );
    });
    refund = { amount, method: "bank", at: Date.now(), actionId };
  }

  try {
    await cancelSubOrder(orderId, vendorId, { reason, refund, returnOverride });
  } catch (error) {
    /* ბანკში ფული უკვე წავიდა, ჩვენთან კი არ ჩაიწერა. ეს ერთადერთი
       მდგომარეობაა, სადაც ორი წყარო ერთმანეთს ეწინააღმდეგება, ამიტომ
       ლოგში სახელით იწერება. ხელახალი დაჭერა მას ასწორებს. */
    if (refund.method === "bank") {
      console.error("BOG_REFUNDED_NOT_RECORDED", orderId, vendorId, refund, error);
    }
    throw error;
  }
  return refund;
}

/**
 * ბანკის მოთხოვნამდე ნიშნავს, რომ დაბრუნება დაიწყო.
 *
 * აბრუნებს `true`-ს, თუ ეს განმეორებითი ცდაა. ტრანზაქციაშია, რომ ორმა
 * ერთდროულმა დაჭერამ ერთი და იგივე პასუხი არ მიიღოს „პირველი ვარ"-ზე.
 * ორივე მაინც იმავე გასაღებით მიდის ბანკში, ანუ ფული ერთხელ ბრუნდება.
 */
async function markRefundStarted(
  subRef: FirebaseFirestore.DocumentReference
): Promise<boolean> {
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(subRef);
    const sub = snap.data() as SubOrder | undefined;
    if (!sub) throw new CancelError("ქვე-შეკვეთა ვერ მოიძებნა");
    if (sub.status === "cancelled") {
      throw new CancelError("ეს შეკვეთა უკვე გაუქმებულია");
    }
    /* ხელახლა, ბანკამდე ბოლო მომენტში: მაღაზიის მოხსნა `refundStartedAt`-ს
       ამოწმებს, ანუ ამ ტრანზაქციის შემდეგ მოთხოვნა ვეღარ გაქრება. */
    assertOpenRequest(sub);

    const now = Date.now();
    const started = sub.refundStartedAt ?? null;
    if (started !== null && now - started > RETRY_WINDOW_MS) {
      throw new CancelError(
        "ამ შეკვეთის დაბრუნება ბანკს დღეზე მეტი ხნის წინ გაეგზავნა. შეამოწმეთ manager.bog.ge-ზე: თუ თანხა დაბრუნდა, მონიშნეთ „ხელით დავაბრუნე“, თუ არა, დააბრუნეთ იქ და მერე მონიშნეთ."
      );
    }
    if (started === null) {
      tx.update(subRef, { refundStartedAt: now, updatedAt: now });
    }
    return started !== null;
  });
}
