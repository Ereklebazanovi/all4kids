import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getPlatformSettings } from "@/lib/server/settings";
import type {
  Order,
  OrderItem,
  Product,
  SubOrder,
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
  deliveryAddress: string;
}

export class CheckoutError extends Error {}

/** ლარები, 2 ათწილადამდე, მცურავი წერტილის ცდომილების გარეშე */
function money(value: number): number {
  return Math.round(value * 100) / 100;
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
  if (input.items.length === 0) {
    throw new CheckoutError("კალათა ცარიელია");
  }

  const settings = await getPlatformSettings();
  if (!settings.checkoutEnabled) {
    throw new CheckoutError("გადახდები დროებით გათიშულია");
  }

  const orderRef = adminDb.collection(COLLECTIONS.orders).doc();

  const totalAmount = await adminDb.runTransaction(async (tx) => {
    // ---- ყველა წაკითხვა ჯერ (Firestore-ის მოთხოვნა) ----
    const productRefs = input.items.map((i) =>
      adminDb.collection(COLLECTIONS.products).doc(i.productId)
    );
    const productSnaps = await tx.getAll(...productRefs);

    const products = new Map<string, Product>();
    productSnaps.forEach((snap) => {
      if (snap.exists) {
        products.set(snap.id, { ...(snap.data() as Omit<Product, "id">), id: snap.id });
      }
    });

    // ვალიდაცია: არსებობს, გამოქვეყნებულია, მარაგი ყოფნის
    for (const item of input.items) {
      const product = products.get(item.productId);
      if (!product) throw new CheckoutError("პროდუქტი ვეღარ მოიძებნა");
      if (product.status !== "approved") {
        throw new CheckoutError(`„${product.name}" აღარ იყიდება`);
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new CheckoutError("რაოდენობა არასწორია");
      }
      if (product.stock < item.quantity) {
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

    const customerSnap = await tx.get(
      adminDb.collection(COLLECTIONS.users).doc(customerUid)
    );
    const customerEmail = customerSnap.exists
      ? ((customerSnap.data() as User).email ?? "")
      : "";

    // ---- გაანგარიშება ვენდორების მიხედვით ----
    const byVendor = new Map<string, OrderItem[]>();
    for (const item of input.items) {
      const product = products.get(item.productId)!;
      const list = byVendor.get(product.vendorId) ?? [];
      list.push({
        productId: product.id,
        name: product.name,
        // ფასი ბაზიდან, არა კლიენტიდან
        price: product.salePrice ?? product.price,
        quantity: item.quantity,
        image: product.images[0] ?? "",
      });
      byVendor.set(product.vendorId, list);
    }

    const now = Date.now();
    const subOrders: SubOrder[] = [];
    let grandTotal = 0;

    for (const [vendorId, items] of byVendor) {
      const vendor = vendors.get(vendorId);
      if (!vendor || vendor.status !== "approved") {
        throw new CheckoutError("ერთ-ერთი გამყიდველი დროებით მიუწვდომელია");
      }

      const itemsTotal = money(
        items.reduce((sum, i) => sum + i.price * i.quantity, 0)
      );
      // ვენდორის ინდივიდუალური პირობები, თუ დაყენებულია
      const deliveryFee = vendor.deliveryFee ?? settings.defaultDeliveryFee;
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
        commissionPercent,
        commissionAmount,
        vendorEarnings,
        status: "new",
        paidOutAt: null,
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
      deliveryAddress: input.deliveryAddress,
      totalAmount: grandTotal,
      paymentStatus: "pending",
      vendorIds: [...byVendor.keys()],
      createdAt: now,
      updatedAt: now,
    };
    tx.set(orderRef, order);

    for (const sub of subOrders) {
      tx.set(orderRef.collection(COLLECTIONS.subOrders).doc(sub.vendorId), sub);
    }

    // მარაგის რეზერვაცია
    for (const item of input.items) {
      tx.update(adminDb.collection(COLLECTIONS.products).doc(item.productId), {
        stock: FieldValue.increment(-item.quantity),
        updatedAt: now,
      });
    }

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

  await adminDb.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new CheckoutError("შეკვეთა ვერ მოიძებნა");

    const order = orderSnap.data() as Order;
    // იდემპოტენტურობა, გადახდის დადასტურება ორჯერ არ უნდა ჩაითვალოს
    if (order.paymentStatus !== "pending") return;

    const subSnaps = await tx.get(orderRef.collection(COLLECTIONS.subOrders));
    const subOrders = subSnaps.docs.map((d) => d.data() as SubOrder);

    const now = Date.now();

    tx.update(orderRef, {
      paymentStatus: success ? "paid" : "failed",
      updatedAt: now,
      ...(paymentId ? { paymentId } : {}),
    });

    if (success) {
      for (const sub of subOrders) {
        tx.update(adminDb.collection(COLLECTIONS.vendors).doc(sub.vendorId), {
          pendingBalance: FieldValue.increment(sub.vendorEarnings),
          updatedAt: now,
        });
      }
    } else {
      // მარაგის დაბრუნება
      for (const sub of subOrders) {
        for (const item of sub.items) {
          tx.update(adminDb.collection(COLLECTIONS.products).doc(item.productId), {
            stock: FieldValue.increment(item.quantity),
            updatedAt: now,
          });
        }
        tx.update(orderRef.collection(COLLECTIONS.subOrders).doc(sub.vendorId), {
          status: "cancelled",
          updatedAt: now,
        });
      }
    }
  });
}
