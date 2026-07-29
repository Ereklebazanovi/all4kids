import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { Order, PayoutRecord, SubOrder, Vendor } from "@/types";

export class PayoutError extends Error {}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface PayoutPreview {
  vendorId: string;
  businessName: string;
  /** გადასარიცხი თანხა (გაყიდვები − საკომისიო + მიტანა) */
  amount: number;
  grossSales: number;
  commissionAmount: number;
  orderCount: number;
  /** სად უნდა გადაირიცხოს. ცარიელი ნიშნავს, რომ ვენდორს ჯერ არ შეუვსია */
  iban: string;
  accountHolder: string;
}

/** ვენდორის ჯერ გადაურიცხავი, გადახდილი ქვე-შეკვეთები */
async function collectUnpaid(vendorId: string): Promise<{
  subOrders: { orderId: string; sub: SubOrder }[];
  grossSales: number;
  commissionAmount: number;
  amount: number;
}> {
  const ordersSnap = await adminDb
    .collection(COLLECTIONS.orders)
    .where("vendorIds", "array-contains", vendorId)
    .get();

  const paidOrderIds = ordersSnap.docs
    .filter((d) => (d.data() as Order).paymentStatus === "paid")
    .map((d) => d.id);

  if (paidOrderIds.length === 0) {
    return { subOrders: [], grossSales: 0, commissionAmount: 0, amount: 0 };
  }

  const subSnaps = await adminDb.getAll(
    ...paidOrderIds.map((orderId) =>
      adminDb
        .collection(COLLECTIONS.orders)
        .doc(orderId)
        .collection(COLLECTIONS.subOrders)
        .doc(vendorId)
    )
  );

  const subOrders: { orderId: string; sub: SubOrder }[] = [];
  let grossSales = 0;
  let commissionAmount = 0;
  let amount = 0;

  subSnaps.forEach((snap) => {
    if (!snap.exists) return;
    const sub = snap.data() as SubOrder;
    // უკვე გატარებული ან გაუქმებული არ ითვლება
    if (sub.paidOutAt !== null || sub.status === "cancelled") return;

    subOrders.push({ orderId: sub.orderId, sub });
    grossSales = money(grossSales + sub.itemsTotal);
    commissionAmount = money(commissionAmount + sub.commissionAmount);
    amount = money(amount + sub.vendorEarnings);
  });

  return { subOrders, grossSales, commissionAmount, amount };
}

/** ყველა ვენდორი, ვისაც გადასარიცხი თანხა აქვს */
export async function getPayoutPreviews(): Promise<PayoutPreview[]> {
  const vendorsSnap = await adminDb
    .collection(COLLECTIONS.vendors)
    .where("status", "==", "approved")
    .get();

  const previews = await Promise.all(
    vendorsSnap.docs.map(async (doc) => {
      const vendor = doc.data() as Vendor;
      const { grossSales, commissionAmount, amount, subOrders } =
        await collectUnpaid(doc.id);
      return {
        vendorId: doc.id,
        businessName: vendor.businessName,
        amount,
        grossSales,
        commissionAmount,
        orderCount: subOrders.length,
        iban: vendor.payout?.iban ?? "",
        accountHolder: vendor.payout?.accountHolder ?? "",
      };
    })
  );

  return previews
    .filter((p) => p.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

/**
 * გადარიცხვის დაფიქსირება, ატომურად:
 * ჟურნალში ჩანაწერი + ბალანსის შემცირება + ქვე-შეკვეთების მონიშვნა.
 * თუ რომელიმე ჩავარდა, არაფერი იწერება, თანხა ვერსად „დაიკარგება".
 */
export async function recordPayout(
  vendorId: string,
  adminUid: string,
  note?: string
): Promise<PayoutRecord> {
  const vendorRef = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  const payoutRef = vendorRef.collection(COLLECTIONS.payouts).doc();

  return adminDb.runTransaction(async (tx) => {
    const vendorSnap = await tx.get(vendorRef);
    if (!vendorSnap.exists) throw new PayoutError("ვენდორი ვერ მოიძებნა");

    /* ანგარიშის გარეშე გადარიცხვა არ ტარდება.
       ეს არ არის ფორმალობა: ჟურნალში ჩანაწერი ნიშნავს „ფული გაგზავნილია"
       და ბალანსსაც აკლებს. თუ ანგარიში არ ვიცით, ფული არსად გაგზავნილა და
       ჩანაწერი ტყუილი იქნებოდა. */
    const vendor = vendorSnap.data() as Vendor;
    if (!vendor.payout?.iban) {
      throw new PayoutError(
        "ვენდორს საბანკო ანგარიში შევსებული არ აქვს. გადარიცხვა ვერ გატარდება."
      );
    }

    const ordersSnap = await tx.get(
      adminDb
        .collection(COLLECTIONS.orders)
        .where("vendorIds", "array-contains", vendorId)
    );

    const paidOrderIds = ordersSnap.docs
      .filter((d) => (d.data() as Order).paymentStatus === "paid")
      .map((d) => d.id);

    if (paidOrderIds.length === 0) {
      throw new PayoutError("გადასარიცხი თანხა არ არის");
    }

    const subRefs = paidOrderIds.map((orderId) =>
      adminDb
        .collection(COLLECTIONS.orders)
        .doc(orderId)
        .collection(COLLECTIONS.subOrders)
        .doc(vendorId)
    );
    const subSnaps = await tx.getAll(...subRefs);

    const toMark: FirebaseFirestore.DocumentReference[] = [];
    let grossSales = 0;
    let commissionAmount = 0;
    let amount = 0;

    subSnaps.forEach((snap, index) => {
      if (!snap.exists) return;
      const sub = snap.data() as SubOrder;
      if (sub.paidOutAt !== null || sub.status === "cancelled") return;

      toMark.push(subRefs[index]);
      grossSales = money(grossSales + sub.itemsTotal);
      commissionAmount = money(commissionAmount + sub.commissionAmount);
      amount = money(amount + sub.vendorEarnings);
    });

    if (amount <= 0) throw new PayoutError("გადასარიცხი თანხა არ არის");

    const now = Date.now();
    const payout: PayoutRecord = {
      id: payoutRef.id,
      vendorId,
      amount,
      grossSales,
      commissionAmount,
      recordedBy: adminUid,
      createdAt: now,
      ...(note ? { note } : {}),
    };

    tx.set(payoutRef, payout);
    tx.update(vendorRef, {
      // ზუსტად გატარებული თანხით ვამცირებთ, არ ვანულებთ,
      // რომ პარალელურად შემოსული გაყიდვა არ წაიშალოს
      pendingBalance: FieldValue.increment(-amount),
      updatedAt: now,
    });
    for (const ref of toMark) {
      tx.update(ref, { paidOutAt: now, updatedAt: now });
    }

    return payout;
  });
}
