import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { FulfillmentStatus, Order, SubOrder, Vendor } from "@/types";

/** ქვე-შეკვეთა + მყიდველის საკონტაქტო მონაცემები (მიტანისთვის საჭირო) */
export interface VendorOrder extends SubOrder {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentStatus: Order["paymentStatus"];
}

/**
 * ვენდორის შეკვეთები, ახლებით.
 *
 * ჯერ ვიღებთ შეკვეთებს, სადაც ეს ვენდორი მონაწილეობს, მერე თითოეულიდან
 * მხოლოდ საკუთარ ქვე-შეკვეთას, ასე ვენდორი სხვისი პროდუქტების ხედვას ვერ ახერხებს.
 *
 * დალაგებაც და ჭერიც ბაზაშია. ადრე იკითხებოდა ვენდორის **ყველა** შეკვეთა,
 * ანუ პანელის ღირებულება ისტორიის სიგრძეს მიჰყვებოდა: ვენდორი, რომელიც
 * კარგად ყიდის, პანელს ყოველ გახსნაზე უფრო ძვირად უხდიდა.
 *
 * რაც აქ ჯერ რჩება: გადაუხდელი შეკვეთაც იკითხება და მერე კოდში იფილტრება,
 * ხოლო ქვე-შეკვეთა თითოეულზე ცალკე იკითხება. სწორი გამოსავალი ქვე-შეკვეთებზე
 * პირდაპირი collection group მოთხოვნაა, როგორც გადარიცხვებზე გავაკეთეთ,
 * მაგრამ მას მყიდველის სახელი და ტელეფონი ქვე-შეკვეთაშივე სჭირდება. ეს
 * ცალკე მიგრაციაა და იმავე ნაბიჯზე AUDIT 13-საც ხურავს (ვენდორს მშობელი
 * შეკვეთის კითხვა აღარ დასჭირდება).
 */
export async function getVendorOrders(vendorId: string): Promise<VendorOrder[]> {
  const ordersSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.orders),
      where("vendorIds", "array-contains", vendorId),
      orderBy("createdAt", "desc"),
      fsLimit(PANEL_LIMIT)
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

/**
 * შესრულების სტატუსი წინ. `cancelled` აქ განზრახ არ ჯდება, იხილე ქვემოთ.
 *
 * მოთხოვნა სერვერზე გადის და პირდაპირ Firestore-ში აღარ იწერება:
 * „ჩაბარებულად" მონიშვნა თარიღს აჩენს, თარიღიდან კი ითვლება როგორც
 * მყიდველის 14 დღიანი დაბრუნების ვადა, ისე ვენდორის თანხის მომწიფება.
 * კლიენტზე ნაწერი თარიღი ბრაუზერის საათს ნიშნავს, ანუ თანხის ადრე
 * მიღების გზას.
 */
export async function setSubOrderStatus(
  orderId: string,
  vendorId: string,
  status: Exclude<FulfillmentStatus, "cancelled">
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/orders/status", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, vendorId, status }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "სტატუსი ვერ შეიცვალა");
  }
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

/** ერთი შეკვეთა მყიდველის თვალით: ვისგან რა მოდის და რა სტადიაზეა */
export interface CustomerOrder extends Order {
  parts: {
    sub: SubOrder;
    vendorName: string;
    /** მიტანის შესათანხმებლად, თუ ვენდორს ნომერი აქვს მითითებული */
    vendorPhone?: string;
  }[];
}

/** ერთდროულად რამდენი შეკვეთა ჩანს. ისტორია ჭერის გარეშე არ იკითხება. */
const CUSTOMER_ORDERS_LIMIT = 20;

/**
 * მყიდველის შეკვეთები, ახლები პირველ ადგილას.
 *
 * ქვე-შეკვეთები თითო შეკვეთაზე ცალკე იკითხება. ეს N+1-ია, მაგრამ N ჭერით
 * შემოსაზღვრულია: მრავალვენდორიან შეკვეთაში მყიდველს სწორედ ის აინტერესებს,
 * ვისგან რა მოდის და რომელი ნაწილი სად არის, ანუ ეს მონაცემი აუცილებელია.
 *
 * ვენდორების სახელები თითო id-ზე ერთხელ იკითხება და არა თითო ნაწილზე.
 */
export async function getCustomerOrders(
  customerUid: string
): Promise<CustomerOrder[]> {
  const ordersSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.orders),
      where("customerUid", "==", customerUid),
      orderBy("createdAt", "desc"),
      fsLimit(CUSTOMER_ORDERS_LIMIT)
    )
  );

  const orders = ordersSnap.docs.map(
    (d) => ({ ...(d.data() as Order), id: d.id }) as Order
  );
  if (orders.length === 0) return [];

  const subsByOrder = await Promise.all(
    orders.map(async (order) => {
      const snap = await getDocs(
        collection(db, COLLECTIONS.orders, order.id, COLLECTIONS.subOrders)
      );
      return snap.docs.map((d) => d.data() as SubOrder);
    })
  );

  // ვენდორის პროფილი საჯაროდ იკითხება, ამიტომ სახელიც და ნომერიც აქედან მოდის
  const vendorIds = [...new Set(subsByOrder.flat().map((sub) => sub.vendorId))];
  const vendorSnaps = await Promise.all(
    vendorIds.map((id) => getDoc(doc(db, COLLECTIONS.vendors, id)))
  );
  const vendors = new Map(
    vendorSnaps
      .filter((snap) => snap.exists())
      .map((snap) => [snap.id, snap.data() as Vendor])
  );

  return orders.map((order, index) => ({
    ...order,
    parts: subsByOrder[index].map((sub) => ({
      sub,
      vendorName: vendors.get(sub.vendorId)?.businessName ?? "გამყიდველი",
      vendorPhone: vendors.get(sub.vendorId)?.contacts?.phone,
    })),
  }));
}
