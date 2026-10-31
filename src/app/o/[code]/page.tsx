import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { resolveOrderLink } from "@/lib/server/order-links";
import { isThreadOpen, threadRef } from "@/lib/server/request-threads";
import { isReturnWindowOpen } from "@/lib/order-status";
import { orderNumber } from "@/lib/format";
import OrderLinkView, { type LinkedOrder } from "@/components/orders/OrderLinkView";
import type { Order, RequestThread, SubOrder, Vendor } from "@/types";

/* ==========================================================================
   შეკვეთის პირადი გვერდი, `all4kids.ge/o/{code}`.

   შესვლის გარეშე იხსნება, ნებისმიერ ტელეფონზე და ბრაუზერში: ბმული SMS-სა
   და წერილში მიდის და მისი ქონა თავად არის მტკიცებულება. იხ.
   `lib/order-link.ts`, რატომ კოდი და არა შეკვეთის ნომერი.

   **გვერდზე მხოლოდ ის წერია, რაც მყიდველს სჭირდება:** ნივთები, სტატუსი,
   ჯამი და მაღაზიის ნომერი. მისამართი, ტელეფონი და ფოსტა განზრახ არ
   ჩანს: ბმული შეიძლება ვინმეს გადაუგზავნონ, და ეს ის ველებია, რომლებიც
   გადაგზავნილ ბმულს არაფერში სჭირდება.

   სერვერზე იხატება და `firebase-admin`-ით იკითხება, რადგან სტუმარს
   შეკვეთის წაკითხვის უფლება მხოლოდ თავის, უკვე დაკარგულ სესიაში ჰქონდა.
   ========================================================================== */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "შეკვეთა",
  /* პირადი გვერდია: საძიებოში არ უნდა მოხვდეს, და კოდი სხვა საიტზე
     გადასვლისას მისამართის ზოლიდან არ უნდა გაჟონოს. */
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * შეკვეთა გვერდისთვის, ან `null`.
 *
 * კომპონენტის გარეთაა, რადგან დაბრუნების ვადა დროზეა დამოკიდებული: ის
 * სერვერზე ერთხელ ითვლება და გვერდს მზა პასუხად გადაეცემა, რენდერის
 * დროს კი არ იკითხება.
 */
async function loadLinkedOrder(code: string): Promise<LinkedOrder | null> {
  const orderId = await resolveOrderLink(code);
  if (!orderId) return null;

  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const [orderSnap, subSnaps] = await Promise.all([
    orderRef.get(),
    orderRef.collection(COLLECTIONS.subOrders).get(),
  ]);
  if (!orderSnap.exists) return null;

  const order = orderSnap.data() as Order;
  const subs = subSnaps.docs.map((doc) => doc.data() as SubOrder);

  /* მიმოწერა მხოლოდ იმ ნაწილზე იკითხება, სადაც ის არსებობს ან შეიძლება
     დაიწყოს: დანარჩენზე წაკითხვა უბრალოდ დაიხარჯებოდა. */
  const threaded = subs.filter((sub) => isThreadOpen(sub) || (sub.messageCount ?? 0) > 0);
  const [vendorSnaps, threadSnaps] = await Promise.all([
    subs.length > 0
      ? adminDb.getAll(
          ...subs.map((sub) => adminDb.collection(COLLECTIONS.vendors).doc(sub.vendorId))
        )
      : [],
    threaded.length > 0
      ? adminDb.getAll(...threaded.map((sub) => threadRef(orderId, sub.vendorId)))
      : [],
  ]);
  const threads = new Map(
    threadSnaps
      .filter((snap) => snap.exists)
      .map((snap) => {
        const thread = snap.data() as RequestThread;
        return [thread.vendorId, thread.messages ?? []];
      })
  );
  const vendors = new Map(
    vendorSnaps
      .filter((snap) => snap.exists)
      .map((snap) => [snap.id, snap.data() as Vendor])
  );

  const now = Date.now();
  return {
    tag: orderNumber(orderId),
    createdAt: order.createdAt,
    paymentStatus: order.paymentStatus,
    totalAmount: order.totalAmount,
    parts: subs.map((sub) => ({
      vendorId: sub.vendorId,
      vendorName: vendors.get(sub.vendorId)?.businessName ?? "მაღაზია",
      vendorPhone: vendors.get(sub.vendorId)?.contacts?.phone ?? null,
      status: sub.status,
      returnReceivedAt: sub.returnReceivedAt ?? null,
      items: sub.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
      })),
      deliveryFee: sub.deliveryFee,
      returnWindowOpen: isReturnWindowOpen(sub.deliveredAt, now),
      cancelRequestedByBuyer: Boolean(sub.cancelRequested) && sub.cancelRequestedBy === "buyer",
      cancelRequested: Boolean(sub.cancelRequested),
      cancelRequestedByShop: Boolean(sub.cancelRequested) && sub.cancelRequestedBy === "vendor",
      returnRequested: Boolean(sub.returnRequested),
      refundedAmount: sub.status === "cancelled" ? (sub.refund?.amount ?? 0) : 0,
      thread: threaded.includes(sub)
        ? { messages: threads.get(sub.vendorId) ?? [], open: isThreadOpen(sub) }
        : null,
      // ვენდორის საკუთარი მოთხოვნის უარი მყიდველის საქმე არ არის
      rejected:
        sub.rejectedRequest?.by === "buyer" && sub.status !== "cancelled"
          ? { kind: sub.rejectedRequest.kind, reason: sub.rejectedRequest.reason }
          : null,
    })),
  };
}

export default async function OrderLinkPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const order = await loadLinkedOrder(code);
  if (!order) notFound();
  return <OrderLinkView code={code} order={order} />;
}
