import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVendorPayoutSummary, type VendorPayoutSummary } from "@/lib/server/payouts";
import type {
  FulfillmentStatus,
  ModerationStatus,
  Order,
  PayoutRecord,
  SubOrder,
  User,
  Vendor,
} from "@/types";

/** რამდენი ბოლო შეკვეთა და გადარიცხვა ჩანს მაღაზიის გვერდზე */
const RECENT_ORDERS = 10;
const RECENT_PAYOUTS = 5;

const LISTING_STATUSES: ModerationStatus[] = ["approved", "pending", "rejected", "suspended"];

export type ListingCountsByStatus = Record<ModerationStatus, number>;

/** ბოლო შეკვეთის ის ნაწილი, რაც ადმინს მაღაზიის გვერდზე სჭირდება */
export interface VendorOverviewOrder {
  orderId: string;
  createdAt: number;
  status: FulfillmentStatus;
  paymentStatus: Order["paymentStatus"];
  itemsTotal: number;
  deliveryFee: number;
  vendorEarnings: number;
  customerName: string;
  city: string;
  cancelRequested: boolean;
  returnRequested: boolean;
  paidOut: boolean;
}

export interface VendorOverview {
  vendor: Vendor;
  /** მფლობელის ელფოსტა: დამტკიცების წერილი სწორედ აქ მიდის */
  email: string;
  money: VendorPayoutSummary;
  listings: { products: ListingCountsByStatus; services: ListingCountsByStatus };
  recentOrders: VendorOverviewOrder[];
  recentPayouts: PayoutRecord[];
}

export class VendorOverviewError extends Error {}

async function countByStatus(
  collectionName: string,
  vendorId: string
): Promise<ListingCountsByStatus> {
  const counts = await Promise.all(
    LISTING_STATUSES.map(async (status) => {
      const snap = await adminDb
        .collection(collectionName)
        .where("vendorId", "==", vendorId)
        .where("status", "==", status)
        .count()
        .get();
      return [status, snap.data().count] as const;
    })
  );
  return Object.fromEntries(counts) as ListingCountsByStatus;
}

/**
 * ერთი მაღაზიის სრული სურათი ადმინისთვის.
 *
 * ადრე ყველაფერი ვენდორების სიის ერთ ბარათზე იყო ჩატენილი, ხოლო ის, რაც
 * მაღაზიასთან მუშაობისას ყველაზე ხშირად სჭირდება (ბოლო შეკვეთები,
 * მოდერაციაზე მდგარი ნივთები, გადარიცხვები) საერთოდ არსად ჩანდა.
 *
 * ხარჯი შეზღუდულია და არ იზრდება მაღაზიის ზომასთან ერთად: ნივთები
 * `count()`-ით ითვლება (8 აგრეგაცია), შეკვეთებიდან მხოლოდ ბოლო ათი
 * იკითხება, გადარიცხვებიდან ბოლო ხუთი. ყველა მოთხოვნა არსებულ ინდექსებზეა,
 * გაზომილია 14 ოქტომბერს.
 */
export async function getVendorOverview(vendorId: string): Promise<VendorOverview> {
  const vendorRef = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  const vendorSnap = await vendorRef.get();
  if (!vendorSnap.exists) throw new VendorOverviewError("მაღაზია ვერ მოიძებნა. განაახლეთ სია.");
  const vendor = { ...(vendorSnap.data() as Vendor), id: vendorSnap.id };

  const [userSnap, money, products, services, ordersSnap, payoutsSnap] = await Promise.all([
    adminDb.collection(COLLECTIONS.users).doc(vendor.ownerUid || vendorId).get(),
    getVendorPayoutSummary(vendorId),
    countByStatus(COLLECTIONS.products, vendorId),
    countByStatus(COLLECTIONS.services, vendorId),
    adminDb
      .collectionGroup(COLLECTIONS.subOrders)
      .where("vendorId", "==", vendorId)
      .where("paymentStatus", "in", ["paid", "refunded"])
      .orderBy("createdAt", "desc")
      .limit(RECENT_ORDERS)
      .get(),
    vendorRef
      .collection(COLLECTIONS.payouts)
      .orderBy("createdAt", "desc")
      .limit(RECENT_PAYOUTS)
      .get(),
  ]);

  const recentOrders = ordersSnap.docs.map((doc): VendorOverviewOrder => {
    const sub = doc.data() as SubOrder & { paymentStatus?: Order["paymentStatus"] };
    return {
      orderId: sub.orderId,
      createdAt: sub.createdAt,
      status: sub.status,
      paymentStatus: sub.paymentStatus ?? "paid",
      itemsTotal: sub.itemsTotal,
      deliveryFee: sub.deliveryFee,
      vendorEarnings: sub.vendorEarnings,
      customerName: sub.customerName ?? "",
      city: sub.city ?? "",
      cancelRequested: sub.cancelRequested === true,
      returnRequested: sub.returnRequested === true,
      paidOut: (sub.paidOutAt ?? null) !== null,
    };
  });

  return {
    vendor,
    email: userSnap.exists ? ((userSnap.data() as User).email ?? "") : "",
    money,
    listings: { products, services },
    recentOrders,
    recentPayouts: payoutsSnap.docs.map((doc) => ({ ...(doc.data() as PayoutRecord), id: doc.id })),
  };
}
