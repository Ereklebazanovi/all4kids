import {
  collection,
  collectionGroup,
  doc,
  getDocFromServer as getDoc,
  getDocsFromServer as getDocs,
  limit as fsLimit,
  orderBy,
  query,
  startAfter,
  type QueryDocumentSnapshot,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { getPublicVendors } from "@/services/public-vendors";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type {
  CartItem,
  FulfillmentStatus,
  Order,
  OrderItem,
  Product,
  SubOrder,
  ThreadMessage,
} from "@/types";

/**
 * ქვე-შეკვეთა + მყიდველის საკონტაქტო მონაცემები (მიტანისთვის საჭირო).
 *
 * `SubOrder`-ში ეს ველები არჩევითია, რადგან ძველ ჩანაწერებს არ ჰქონდათ.
 * აქ სავალდებულოა: ვენდორის სია მხოლოდ შევსებულ ჩანაწერებს იღებს, ხოლო
 * შევსება ერთხელ გაიარა (`node backfill-suborders.mjs`). გამოტოვებული
 * ჩანაწერი მოთხოვნაში ისედაც არ დაბრუნდებოდა: Firestore ტოლობის
 * მოთხოვნაში არ აბრუნებს დოკუმენტს, რომელსაც ველი ფიზიკურად არ აქვს.
 */
export interface VendorOrder extends SubOrder {
  customerName: string;
  customerPhone: string;
  city: string;
  deliveryAddress: string;
  paymentStatus: Order["paymentStatus"];
}

/**
 * ვენდორის შეკვეთები, ახლებით.
 *
 * ერთი მოთხოვნა პირდაპირ ქვე-შეკვეთებზე, ისევე როგორც გადარიცხვებზე.
 *
 * ადრე ეს ორ ნაბიჯად ხდებოდა: ჯერ იკითხებოდა მშობელი შეკვეთები, სადაც ეს
 * ვენდორი მონაწილეობს, მერე თითოეულიდან მისი ქვე-შეკვეთა ცალკე. ორმაგი
 * ხარჯი, პლუს გადაუხდელი შეკვეთებიც იკითხებოდა და მერე კოდში იშლებოდა.
 *
 * ახლა გადაუხდელი საერთოდ არ იკითხება: `paymentStatus` ქვე-შეკვეთაშივე
 * წერია და ფილტრი ბაზის მხარესაა.
 *
 * **უსაფრთხოების მხარე უფრო მნიშვნელოვანია, ვიდრე ხარჯი.** მშობელ შეკვეთაში
 * წერია მყიდველის ელფოსტა, მთელი შეკვეთის თანხა და დანარჩენი გამყიდველების
 * ვინაობა. მიტანისთვის საჭიროა მხოლოდ სახელი, ტელეფონი, ქალაქი და მისამართი.
 * ვენდორს ახლა მშობელი შეკვეთის კითხვა აღარ სჭირდება, ანუ ეს კარი წესებში
 * შეიძლება დაიკეტოს.
 */
export async function getVendorOrders(vendorId: string): Promise<VendorOrder[]> {
  const snap = await getDocs(
    query(
      collectionGroup(db, COLLECTIONS.subOrders),
      where("vendorId", "==", vendorId),
      /* `refunded`-იც, თორემ მთლიანად გაუქმებული შეკვეთა სიიდან ქრებოდა:
         ბოლო მაღაზიის გაუქმება შეკვეთას `refunded`-ად აქცევს, და ვენდორი
         ვეღარ ხედავდა, რომ ის გაუქმდა და თანხა აღარ ერიცხება. პანელს ამის
         ადგილი ისედაც აქვს („დასრულებული", „გაუქმდა"). ინდექსი იგივეა:
         `in` მასზე ტოლობასავით მუშაობს. */
      where("paymentStatus", "in", ["paid", "refunded"]),
      orderBy("createdAt", "desc"),
      fsLimit(PANEL_LIMIT)
    )
  );

  return snap.docs.map((d) => d.data() as VendorOrder);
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
): Promise<{ deliveredAt: number | null; payoutEligibleAt: number | null }> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/orders/status", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, vendorId, status }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "სტატუსი ვერ შეიცვალა");
  // სერვერის დაწერილი თარიღები: ეკრანი მათ იყენებს და თავად არ ითვლის
  return {
    deliveredAt: typeof data.deliveredAt === "number" ? data.deliveredAt : null,
    payoutEligibleAt: typeof data.payoutEligibleAt === "number" ? data.payoutEligibleAt : null,
  };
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
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/orders/cancel-request", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, vendorId, reason }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "მოთხოვნა ვერ გაიგზავნა");
  }
}

/** ვენდორი ადასტურებს, რომ დაბრუნებული ნივთი მიიღო (`confirmReturnBySeller`) */
export async function confirmReturnReceived(
  orderId: string,
  vendorId: string,
  verdict: "agree" | "dispute",
  note: string
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/orders/return-received", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, vendorId, verdict, note }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "დასტური ვერ გაიგზავნა");
  }
}

/** მიმოწერა ეკრანისთვის. `buyerHasEmail` მხოლოდ მაღაზიასა და ადმინს მოსდით. */
export interface ThreadState {
  messages: ThreadMessage[];
  open: boolean;
  buyerHasEmail?: boolean;
}

/**
 * მიმოწერის მოთხოვნა მაღაზიის ან ადმინის მხრიდან.
 *
 * მიმოწერა ბრაუზერისთვის დახურულია, ამიტომ ორივე API-ზე გადის. მყიდველის
 * მხარე ცალკეა (`/api/o/{code}/messages`): მას ანგარიში შეიძლება არც ჰქონდეს.
 */
async function threadRequest(
  side: "vendor" | "admin",
  init:
    | { method: "GET"; orderId: string; vendorId: string }
    | { method: "POST"; orderId: string; vendorId: string; text: string; photos: string[] }
): Promise<ThreadState> {
  const token = await auth.currentUser?.getIdToken();
  const path = `/api/${side}/orders/messages`;
  const response =
    init.method === "GET"
      ? await fetch(
          `${path}?${new URLSearchParams({ orderId: init.orderId, vendorId: init.vendorId })}`,
          { headers: { Authorization: `Bearer ${token}` } }
        )
      : await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            orderId: init.orderId,
            vendorId: init.vendorId,
            text: init.text,
            photos: init.photos,
          }),
        });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data.error ?? (init.method === "GET" ? "მიმოწერა ვერ ჩაიტვირთა" : "წერილი ვერ გაიგზავნა")
    );
  }
  return data as ThreadState;
}

export function loadThread(side: "vendor" | "admin", orderId: string, vendorId: string) {
  return threadRequest(side, { method: "GET", orderId, vendorId });
}

export function sendThreadMessage(
  side: "vendor" | "admin",
  orderId: string,
  vendorId: string,
  text: string,
  photos: string[] = []
) {
  return threadRequest(side, { method: "POST", orderId, vendorId, text, photos });
}

/** ვენდორი საკუთარ გაუქმების მოთხოვნას ხსნის და შეკვეთას გააგზავნის */
export async function withdrawCancel(orderId: string, vendorId: string): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/orders/cancel-request", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orderId, vendorId }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "მოთხოვნის მოხსნა ვერ მოხერხდა. სცადეთ ხელახლა.");
  }
}

/**
 * მყიდველის დაბრუნების მოთხოვნა.
 *
 * გაუქმების მოთხოვნისგან განსხვავებით API-ზე გადის: ვადის შემოწმებაც და
 * თარიღიც სერვერისაა.
 */
export async function requestReturn(
  orderId: string,
  vendorId: string,
  reason: string
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(`/api/orders/${orderId}/return`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ vendorId, reason }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "მოთხოვნა ვერ გაიგზავნა");
  }
}

/**
 * მყიდველის გაუქმების მოთხოვნა, ამანათის გაგზავნამდე.
 *
 * სერვერზე გადის იმავე მიზეზით, რაც დაბრუნება: სტატუსის შემოწმება და
 * ვენდორის შეტყობინება ორივე სერვერისაა.
 */
export async function requestBuyerCancel(
  orderId: string,
  vendorId: string,
  reason: string
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(`/api/orders/${orderId}/cancel`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ vendorId, reason }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "მოთხოვნა ვერ გაიგზავნა");
  }
}

/** რა შეიძლება კალათაში დაბრუნდეს და რა ვერა */
export interface ReorderResult {
  items: CartItem[];
  /** აღარ იყიდება: წაშლილია, მოდერაციაზეა ან მაღაზია შეჩერებულია */
  unavailable: string[];
  /** არსებობს, მაგრამ მარაგი გათავდა */
  outOfStock: string[];
}

/**
 * გაუქმებული ნაწილის ხელახლა შეძენა.
 *
 * გაუქმებულ შეკვეთაზე მყიდველს აქამდე გამოსავალი არ ჰქონდა: ხედავდა
 * „გაუქმებულს" და ნივთის თავიდან პოვნა კატალოგში თავად უწევდა.
 *
 * ფასი ბაზიდან იკითხება და არა შეკვეთიდან. შეკვეთაში ჩაწერილი ფასი იმ
 * დღის ფასია: მისით კალათის შევსება ნიშნავდა, რომ მყიდველი ერთ რიცხვს
 * დაინახავდა, checkout კი სხვას ჩამოჭრიდა, რადგან სერვერი ფასს ყოველთვის
 * თავიდან კითხულობს.
 *
 * მიუწვდომელი ცალკე ბრუნდება და ჩუმად არ გამოტოვდება: „ორიდან ერთი
 * დაემატა" და „ორივე დაემატა" მყიდველისთვის სხვადასხვა ამბავია.
 */
export async function reorderItems(items: OrderItem[]): Promise<ReorderResult> {
  const snaps = await Promise.all(
    items.map((item) => getDoc(doc(db, COLLECTIONS.products, item.productId)))
  );

  const result: ReorderResult = { items: [], unavailable: [], outOfStock: [] };

  items.forEach((item, index) => {
    const snap = snaps[index];
    if (!snap.exists()) {
      result.unavailable.push(item.name);
      return;
    }

    const product = snap.data() as Product;
    if (product.status !== "approved") {
      result.unavailable.push(product.name);
      return;
    }
    if (product.stock <= 0) {
      result.outOfStock.push(product.name);
      return;
    }

    result.items.push({
      productId: snap.id,
      vendorId: product.vendorId,
      name: product.name,
      price: product.salePrice ?? product.price,
      image: product.images[0] ?? "",
      // მარაგზე მეტს არ ვამატებთ: checkout ისედაც უარს იტყოდა
      quantity: Math.min(item.quantity, product.stock),
    });
  });

  return result;
}

/** შეკვეთის ერთი ნაწილი: ერთი მაღაზიის ამანათი */
export interface CustomerOrderPart {
  sub: SubOrder;
  vendorName: string;
  /** მიტანის შესათანხმებლად, თუ ვენდორს ნომერი აქვს მითითებული */
  vendorPhone?: string;
}

/** ერთი შეკვეთა მყიდველის თვალით: ვისგან რა მოდის და რა სტადიაზეა */
export interface CustomerOrder extends Order {
  parts: CustomerOrderPart[];
}

/** ვენდორების სახელები და ნომრები ქვე-შეკვეთების მიხედვით, თითოზე ერთხელ */
async function attachVendors(subs: SubOrder[]): Promise<CustomerOrderPart[]> {
  /* სერვერიდან: `vendors` ბრაუზერისთვის დაიხურა (j6-vendor V1). */
  const vendors = await getPublicVendors(subs.map((sub) => sub.vendorId));

  return subs.map((sub) => ({
    sub,
    vendorName: vendors.get(sub.vendorId)?.businessName || "მაღაზია",
    vendorPhone: vendors.get(sub.vendorId)?.phone,
  }));
}

/**
 * ერთი შეკვეთის ნაწილები, დადასტურების გვერდისთვის.
 *
 * `getCustomerOrders` მთელ ისტორიას კითხულობს, აქ კი ერთი შეკვეთა გვჭირდება.
 * გადახდის შემდეგ პირველი კითხვა „რა ვიყიდე" და არა „რა მიყიდია ოდესმე".
 */
export async function getOrderParts(
  orderId: string
): Promise<CustomerOrderPart[]> {
  const snap = await getDocs(
    collection(db, COLLECTIONS.orders, orderId, COLLECTIONS.subOrders)
  );
  const subs = snap.docs.map((d) => d.data() as SubOrder);
  if (subs.length === 0) return [];
  return attachVendors(subs);
}

/** ერთდროულად რამდენი შეკვეთა ჩანს. ისტორია ჭერის გარეშე არ იკითხება. */
const CUSTOMER_ORDERS_LIMIT = 20;
export type CustomerOrderCursor = QueryDocumentSnapshot | null;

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
  customerUid: string,
  after?: QueryDocumentSnapshot
): Promise<{ orders: CustomerOrder[]; cursor: CustomerOrderCursor }> {
  const ordersSnap = await getDocs(
    query(
      collection(db, COLLECTIONS.orders),
      where("customerUid", "==", customerUid),
      orderBy("createdAt", "desc"),
      ...(after ? [startAfter(after)] : []),
      fsLimit(CUSTOMER_ORDERS_LIMIT)
    )
  );

  const orders = ordersSnap.docs.map(
    (d) => ({ ...(d.data() as Order), id: d.id }) as Order
  );
  if (orders.length === 0) return { orders: [], cursor: null };

  const subsByOrder = await Promise.all(
    orders.map(async (order) => {
      const snap = await getDocs(
        collection(db, COLLECTIONS.orders, order.id, COLLECTIONS.subOrders)
      );
      return snap.docs.map((d) => d.data() as SubOrder);
    })
  );

  /* ვენდორები ერთხელ, ყველა შეკვეთაზე ერთად: ერთი და იგივე მაღაზია ხშირად
     რამდენიმე შეკვეთაშია და თითოზე ცალკე კითხვა ტყუილი ხარჯია. */
  const parts = await attachVendors(subsByOrder.flat());
  const byVendorAndOrder = new Map(
    parts.map((part) => [`${part.sub.orderId}:${part.sub.vendorId}`, part])
  );

  return { orders: orders.map((order, index) => ({
    ...order,
    parts: subsByOrder[index].map(
      (sub) =>
        byVendorAndOrder.get(`${sub.orderId}:${sub.vendorId}`) ?? {
          sub,
          vendorName: "მაღაზია",
        }
    ),
  })), cursor: ordersSnap.size === CUSTOMER_ORDERS_LIMIT ? ordersSnap.docs.at(-1)! : null };
}
