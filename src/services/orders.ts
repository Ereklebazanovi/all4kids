import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { FulfillmentStatus, Order, SubOrder } from "@/types";

/** ქვე-შეკვეთა + მყიდველის საკონტაქტო მონაცემები (მიტანისთვის საჭირო) */
export interface VendorOrder extends SubOrder {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentStatus: Order["paymentStatus"];
}

/**
 * ვენდორის შეკვეთები.
 * ჯერ ვიღებთ შეკვეთებს, სადაც ეს ვენდორი მონაწილეობს, მერე თითოეულიდან
 * მხოლოდ საკუთარ ქვე-შეკვეთას, ასე ვენდორი სხვისი პროდუქტების ხედვას ვერ ახერხებს.
 */
export async function getVendorOrders(vendorId: string): Promise<VendorOrder[]> {
  const ordersSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.orders),
      where("vendorIds", "array-contains", vendorId)
    )
  );

  const results = await Promise.all(
    ordersSnap.docs.map(async (orderDoc): Promise<VendorOrder | null> => {
      const order = orderDoc.data() as Order;
      // გადაუხდელი შეკვეთები ვენდორს არ უნდა ვაჩვენოთ
      if (order.paymentStatus !== "paid") return null;

      const subSnap = await getDoc(
        doc(db, COLLECTIONS.orders, orderDoc.id, COLLECTIONS.subOrders, vendorId)
      );
      if (!subSnap.exists()) return null;

      return {
        ...(subSnap.data() as SubOrder),
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        deliveryAddress: order.deliveryAddress,
        paymentStatus: order.paymentStatus,
      };
    })
  );

  return results
    .filter((r): r is VendorOrder => r !== null)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** შესრულების სტატუსი წინ. `cancelled` აქ განზრახ არ ჯდება, იხილე ქვემოთ. */
export async function setSubOrderStatus(
  orderId: string,
  vendorId: string,
  status: Exclude<FulfillmentStatus, "cancelled">
): Promise<void> {
  await updateDoc(
    doc(db, COLLECTIONS.orders, orderId, COLLECTIONS.subOrders, vendorId),
    { status, updatedAt: Date.now() }
  );
}

/**
 * გაუქმების მოთხოვნა. ვენდორი მხოლოდ ნიშნავს, გატარება ადმინზეა.
 *
 * მიზეზი: გადახდილ შეკვეთაზე გაუქმება ფულს ეხება. მყიდველს თანხა უნდა
 * დაუბრუნდეს, ვენდორის ბალანსი შემცირდეს და მარაგი დაბრუნდეს. სამივე ერთად,
 * სერვერზე, ერთ ტრანზაქციაში ხდება. ადრე ვენდორი სტატუსს პირდაპირ წერდა და
 * ბალანსში სამუდამოდ რჩებოდა თანხა, რომელსაც ვერასდროს მიიღებდა.
 */
export async function requestCancel(
  orderId: string,
  vendorId: string,
  reason: string
): Promise<void> {
  await updateDoc(
    doc(db, COLLECTIONS.orders, orderId, COLLECTIONS.subOrders, vendorId),
    { cancelRequested: true, cancelReason: reason, updatedAt: Date.now() }
  );
}
