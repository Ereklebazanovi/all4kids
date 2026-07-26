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

export async function setSubOrderStatus(
  orderId: string,
  vendorId: string,
  status: FulfillmentStatus
): Promise<void> {
  await updateDoc(
    doc(db, COLLECTIONS.orders, orderId, COLLECTIONS.subOrders, vendorId),
    { status, updatedAt: Date.now() }
  );
}
