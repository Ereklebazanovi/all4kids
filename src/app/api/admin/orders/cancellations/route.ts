import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { CancelError, cancelSubOrder } from "@/lib/server/orders";
import type { Order, OrderItem, SubOrder, Vendor } from "@/types";

/** ერთდროულად რამდენ მოთხოვნას ვაჩვენებთ. რიგი გრძელი არ უნდა იყოს. */
const MAX_ROWS = 50;

export interface CancellationRow {
  orderId: string;
  vendorId: string;
  vendorName: string;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  vendorEarnings: number;
  reason: string;
  /** გადახდილია თუ არა: ამაზეა დამოკიდებული, ფული უნდა დაბრუნდეს თუ არა */
  paymentStatus: Order["paymentStatus"];
  createdAt: number;
}

/**
 * ვენდორების გაუქმების მოთხოვნები.
 *
 * collection group მოთხოვნა და არა ყველა შეკვეთის გადარჩევა: რიგი ყოველთვის
 * მოკლეა, კოლექცია კი მუდმივად იზრდება. საჭიროებს `subOrders.cancelRequested`
 * ინდექსს COLLECTION_GROUP სკოპით (`firestore.indexes.json`).
 */
export async function GET(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  try {
    const snap = await adminDb
      .collectionGroup(COLLECTIONS.subOrders)
      .where("cancelRequested", "==", true)
      .limit(MAX_ROWS)
      .get();

    const subs = snap.docs
      .map((d) => d.data() as SubOrder)
      .filter((sub) => sub.status !== "cancelled");

    if (subs.length === 0) return NextResponse.json({ rows: [] });

    // შეკვეთები და ვენდორები თითო id-ზე ერთხელ
    const orderIds = [...new Set(subs.map((sub) => sub.orderId))];
    const vendorIds = [...new Set(subs.map((sub) => sub.vendorId))];

    const [orderSnaps, vendorSnaps] = await Promise.all([
      adminDb.getAll(
        ...orderIds.map((id) => adminDb.collection(COLLECTIONS.orders).doc(id))
      ),
      adminDb.getAll(
        ...vendorIds.map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id))
      ),
    ]);

    const orders = new Map(
      orderSnaps.filter((s) => s.exists).map((s) => [s.id, s.data() as Order])
    );
    const vendorNames = new Map(
      vendorSnaps
        .filter((s) => s.exists)
        .map((s) => [s.id, (s.data() as Vendor).businessName])
    );

    const rows: CancellationRow[] = subs
      .map((sub) => {
        const order = orders.get(sub.orderId);
        if (!order) return null;
        return {
          orderId: sub.orderId,
          vendorId: sub.vendorId,
          vendorName: vendorNames.get(sub.vendorId) ?? "უცნობი",
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          items: sub.items,
          vendorEarnings: sub.vendorEarnings,
          reason: sub.cancelReason ?? "",
          paymentStatus: order.paymentStatus,
          createdAt: sub.createdAt,
        };
      })
      .filter((row): row is CancellationRow => row !== null)
      .sort((a, b) => b.createdAt - a.createdAt);

    return NextResponse.json({ rows });
  } catch (error) {
    console.error("cancellations list failed", error);
    return NextResponse.json({ error: "სია ვერ ჩაიტვირთა" }, { status: 500 });
  }
}

/** გაუქმების გატარება: მარაგი უკან, ბალანსი უკან, სტატუსი გაუქმებული */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { orderId, vendorId, reason } = (await request
    .json()
    .catch(() => ({}))) as {
    orderId?: string;
    vendorId?: string;
    reason?: string;
  };

  if (!orderId || !vendorId) {
    return NextResponse.json(
      { error: "შეკვეთა ან ვენდორი მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    await cancelSubOrder(orderId, vendorId, reason?.trim() || undefined);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("cancelSubOrder failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
