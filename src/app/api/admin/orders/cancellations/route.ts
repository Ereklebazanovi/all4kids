import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { CancelError, rejectSubOrderRequest } from "@/lib/server/orders";
import { BogError } from "@/lib/server/bog";
import { cancelWithRefund } from "@/lib/server/refunds";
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
  /**
   * ვინ ითხოვს. გატარება ორივეზე ერთია, ადმინის ნაბიჯი კი არა: გაუქმებაზე
   * ნივთი ჯერ არ წასულა, დაბრუნებაზე კი ის უკვე მყიდველთანაა და უკან უნდა
   * მოვიდეს.
   */
  kind: "cancel" | "return";
  /**
   * გაუქმებაზე: ვინ ითხოვს. მყიდველის მოთხოვნა (9.1) და ვენდორისა (9.2)
   * ადმინისთვის ერთი ნაბიჯია, მაგრამ ზარისას სხვადასხვა კითხვაა: ერთს
   * „რატომ გადაიფიქრეთ" ეკითხება, მეორეს „ნივთი რატომ არ გაქვთ".
   */
  requestedBy: "vendor" | "buyer";
  /**
   * რამდენი უნდა დაუბრუნდეს მყიდველს.
   *
   * `vendorEarnings` ვენდორის წილია და აქ არასწორი ციფრია: მყიდველმა
   * გადაიხადა პროდუქტების ჯამი პლუს ამ ვენდორის მიტანა, საკომისიოს
   * ჩამოჭრამდე. ბანკი სწორედ ამ თანხას აბრუნებს, ანუ ეს ის რიცხვია,
   * რომელიც ეკრანზე უნდა ეწეროს.
   *
   * მიტანის ტარიფი შიგნითაა, რადგან ეს სრული დაბრუნებაა: პირობების 10.7
   * ტარიფს სწორედ მაშინ აბრუნებს, როცა ვენდორის შეკვეთა მთლიანად ბრუნდება.
   */
  refundAmount: number;
  /**
   * გადახდა ბანკით მოხდა (`bogOrderId`), ანუ თანხა ავტომატურად შეიძლება
   * დაბრუნდეს. სატესტო და ბანკამდელ შეკვეთებზე ეს `false`-ია.
   */
  bankPaid: boolean;
  /**
   * ბანკს ეს დაბრუნება უკვე გაეგზავნა, ჩაწერა კი ვერ მოხერხდა. ადმინმა
   * ეს უნდა იცოდეს, სანამ „ხელით დავაბრუნე“-ს აირჩევს: შეიძლება თანხა
   * უკვე წასული იყოს და ხელით მეორედ დაბრუნდეს.
   */
  refundStarted: boolean;
  /** რამდენი წერილია მოთხოვნის მიმოწერაში (თავად წერილები გახსნისას იკითხება) */
  messageCount: number;
  /** დაბრუნებაზე: მაღაზიის დასტური, რომ ნივთი მიიღო, თუ უკვე დაადასტურა */
  returnConfirmation: NonNullable<SubOrder["returnConfirmation"]> | null;
  /**
   * ვენდორის წილი უკვე გადაირიცხა. მაშინ გაუქმება ბალანსს აღარ ეხება:
   * წილი ვალად იწერება და მომდევნო გადარიცხვას აკლდება (`cancelSubOrder`).
   * რიგის ტექსტი ადრე ორივე შემთხვევაში ბალანსის შემცირებას ჰპირდებოდა
   * (j6-admin AD13).
   */
  paidOut: boolean;
  /**
   * მაღაზიის ინიციატივით რამდენი შეკვეთა გაუქმდა აქამდე (`cancelCount`).
   * ვენდორის წესების 15.1 სისტემატურ გაუქმებას შეჩერების საფუძვლად
   * ასახელებს, და ადმინმა ეს რიცხვი სწორედ დადასტურების მომენტში უნდა
   * დაინახოს.
   */
  vendorCancelCount: number;
}

/**
 * ადმინის რიგი: ვენდორის გაუქმებები და მყიდველის დაბრუნებები ერთად.
 *
 * ერთი ეკრანი და არა ორი, რადგან ადმინის ნაბიჯი ორივეზე ერთი და იგივეა
 * (`cancelSubOrder`): მარაგი უკან, ბალანსი უკან, მყიდველს ფული უბრუნდება.
 * ორი თითქმის იდენტური გვერდი მხოლოდ იმას ნიშნავდა, რომ ერთი მათგანი
 * ოდესმე დაავიწყდებოდათ.
 *
 * ორი collection group მოთხოვნა და არა ყველა შეკვეთის გადარჩევა: რიგი
 * ყოველთვის მოკლეა, კოლექცია კი მუდმივად იზრდება. ორივე ველს სჭირდება
 * COLLECTION_GROUP სკოპის ინდექსი (`firestore.indexes.json`).
 */
export async function GET(request: Request) {
  const startedAt = performance.now();
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }
  const authorizedAt = performance.now();

  try {
    /* `allSettled` და არა `all`: ორი დამოუკიდებელი მოთხოვნაა და ერთის
       ჩავარდნას მეორე არ უნდა წაიღოს. ეს არ არის თეორიული სიფრთხილე, ეს
       ზუსტად მოხდა: ახალი ინდექსის შენების რამდენიმე წუთში `returnRequested`
       მოთხოვნა FAILED_PRECONDITION-ს აგდებდა და ადმინი გაუქმებების რიგსაც
       ვეღარ ხედავდა. ნახევარი რიგი ცარიელ ეკრანზე ჯობია. */
    const [cancelResult, returnResult] = await Promise.allSettled([
      adminDb
        .collectionGroup(COLLECTIONS.subOrders)
        .where("cancelRequested", "==", true)
        .limit(MAX_ROWS)
        .get(),
      adminDb
        .collectionGroup(COLLECTIONS.subOrders)
        .where("returnRequested", "==", true)
        .limit(MAX_ROWS)
        .get(),
    ]);
    const queriedAt = performance.now();
    const incomplete = cancelResult.status === "rejected" || returnResult.status === "rejected";
    const limited = (cancelResult.status === "fulfilled" && cancelResult.value.size === MAX_ROWS) ||
      (returnResult.status === "fulfilled" && returnResult.value.size === MAX_ROWS);
    function result(rows: CancellationRow[]) {
      return NextResponse.json({ rows, incomplete, limited }, {
        headers: {
          "Cache-Control": "private, no-store",
          "Server-Timing": `auth;dur=${(authorizedAt - startedAt).toFixed(1)}, queue;dur=${(queriedAt - authorizedAt).toFixed(1)}, details;dur=${(performance.now() - queriedAt).toFixed(1)}`,
        },
      });
    }

    if (cancelResult.status === "rejected") {
      console.error("cancel queue failed", cancelResult.reason);
    }
    if (returnResult.status === "rejected") {
      console.error("return queue failed", returnResult.reason);
    }

    /* ერთი ქვე-შეკვეთა თეორიულად ორივე სიაში მოხვდება (ვენდორმაც სთხოვა
       გაუქმება და მყიდველმაც დაბრუნება). ასეთი ერთხელ უნდა ჩანდეს, და
       დაბრუნებად, რადგან იქ ნივთი უკვე მყიდველთანაა. */
    const byKey = new Map<string, { sub: SubOrder; kind: "cancel" | "return" }>();
    if (cancelResult.status === "fulfilled") {
      for (const doc of cancelResult.value.docs) {
        const sub = doc.data() as SubOrder;
        byKey.set(`${sub.orderId}/${sub.vendorId}`, { sub, kind: "cancel" });
      }
    }
    if (returnResult.status === "fulfilled") {
      for (const doc of returnResult.value.docs) {
        const sub = doc.data() as SubOrder;
        byKey.set(`${sub.orderId}/${sub.vendorId}`, { sub, kind: "return" });
      }
    }

    const pending = [...byKey.values()].filter(
      (row) => row.sub.status !== "cancelled"
    );
    const subs = pending.map((row) => row.sub);
    const kindOf = new Map(
      pending.map((row) => [`${row.sub.orderId}/${row.sub.vendorId}`, row.kind])
    );

    if (subs.length === 0) return result([]);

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
    const vendorCancels = new Map(
      vendorSnaps
        .filter((s) => s.exists)
        .map((s) => [s.id, (s.data() as Vendor).cancelCount ?? 0])
    );

    const rows: CancellationRow[] = subs
      .map((sub) => {
        const order = orders.get(sub.orderId);
        if (!order) return null;
        const kind = kindOf.get(`${sub.orderId}/${sub.vendorId}`) ?? "cancel";
        return {
          orderId: sub.orderId,
          vendorId: sub.vendorId,
          vendorName: vendorNames.get(sub.vendorId) ?? "უცნობი",
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          items: sub.items,
          vendorEarnings: sub.vendorEarnings,
          reason:
            (kind === "return" ? sub.returnReason : sub.cancelReason) ?? "",
          paymentStatus: order.paymentStatus,
          /* რიგი მოთხოვნის დროზე დგება და არა შეკვეთის შექმნაზე: ადმინს
             ის აინტერესებს, ვინ უფრო დიდხანს ელოდება პასუხს. */
          createdAt:
            (kind === "return" ? sub.returnRequestedAt : sub.cancelRequestedAt) ??
            sub.createdAt,
          kind,
          requestedBy:
            kind === "cancel" && sub.cancelRequestedBy === "buyer" ? "buyer" : "vendor",
          refundAmount: sub.itemsTotal + sub.deliveryFee,
          messageCount: sub.messageCount ?? 0,
          bankPaid: Boolean(order.bogOrderId),
          refundStarted: Boolean(sub.refundStartedAt),
          returnConfirmation: kind === "return" ? sub.returnConfirmation ?? null : null,
          paidOut: (sub.paidOutAt ?? null) !== null,
          vendorCancelCount: vendorCancels.get(sub.vendorId) ?? 0,
        };
      })
      .filter((row): row is CancellationRow => row !== null)
      .sort((a, b) => b.createdAt - a.createdAt);

    return result(rows);
  } catch (error) {
    console.error("cancellations list failed", error);
    return NextResponse.json({ error: "სია ვერ ჩაიტვირთა" }, { status: 500 });
  }
}

/**
 * გაუქმების გატარება: ფული ბანკში უკან, მარაგი უკან, ბალანსი უკან,
 * სტატუსი გაუქმებული (`cancelWithRefund`).
 *
 * `manualRefund` ნიშნავს, რომ ადმინმა თანხა manager.bog.ge-ზე თავად
 * დააბრუნა. დაბრუნებაზე თანხა მხოლოდ მაღაზიის დასტურის შემდეგ ბრუნდება,
 * ან `overrideReason`-ით: ადმინი მიზეზს წერს და ის მისი სახელით ინახება.
 * ამას სერვერი ამოწმებს, არა მხოლოდ ფანჯარა.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { action, orderId, vendorId, reason, manualRefund, overrideReason } = (await request
    .json()
    .catch(() => ({}))) as {
    /** `reject`: უარი მოთხოვნაზე. სხვა ნებისმიერი მნიშვნელობა გატარებაა. */
    action?: string;
    orderId?: string;
    vendorId?: string;
    reason?: string;
    manualRefund?: boolean;
    /** დაბრუნება მაღაზიის დასტურის გარეშე: რატომ */
    overrideReason?: string;
  };

  if (!orderId || !vendorId) {
    return NextResponse.json(
      { error: "შეკვეთა ან ვენდორი მითითებული არ არის" },
      { status: 400 }
    );
  }

  /* უარი ფულს არ ეხება და მიზეზი სავალდებულოა: მას მყიდველი და ვენდორი
     კითხულობენ, და მიზეზის გარეშე უარი ზარად იქცევა. */
  if (action === "reject") {
    const text = (reason ?? "").trim().slice(0, 500);
    if (!text) {
      return NextResponse.json({ error: "მიუთითეთ უარის მიზეზი" }, { status: 400 });
    }
    try {
      await rejectSubOrderRequest(orderId, vendorId, text);
      return NextResponse.json({ ok: true });
    } catch (error) {
      if (error instanceof CancelError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      console.error("rejectSubOrderRequest failed", error);
      return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
    }
  }

  try {
    const refund = await cancelWithRefund({
      orderId,
      vendorId,
      reason: reason?.trim() || undefined,
      manualRefund: manualRefund === true,
      returnOverride: overrideReason?.trim()
        ? { by: uid, reason: overrideReason.trim().slice(0, 500) }
        : null,
    });
    return NextResponse.json({ ok: true, refund });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    // ბანკის უარი: ჩანაწერი რიგში რჩება, შეტყობინება კი შემდეგ ნაბიჯს ამბობს
    if (error instanceof BogError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    console.error("cancelWithRefund failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
