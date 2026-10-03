import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { fetchBogOrder, settle } from "@/lib/server/bog";
import type { Order } from "@/types";

/**
 * გადახდის გადამოწმება ბანკთან, დაბრუნების გვერდიდან.
 *
 * მყიდველი ბანკიდან ბრუნდება ხშირად callback-ზე ადრე, და მაშინ შეკვეთა
 * ჯერ კიდევ `pending`-ია. ამ მისამართის გარეშე გვერდი „გადახდა ვერ
 * შესრულდა"-ს დაწერდა ადამიანს, რომელმაც ეს-ესაა გადაიხადა. ამიტომ გვერდი
 * ბანკს თავად ეკითხება, და პასუხი იმავე `settle()`-ში შედის, რომელშიც
 * callback. ორივე ერთად უსაფრთხოა, რადგან ჩაწერა იდემპოტენტურია.
 *
 * ბმულის პარამეტრს (`?success`) არ ვენდობით: ის ბრაუზერის მისამართის
 * ზოლშია და ნებისმიერს შეუძლია მისი აკრეფა. სიმართლეს მხოლოდ ბანკი
 * ამბობს.
 *
 * მხოლოდ შეკვეთის ავტორისთვის, იმავე მიზეზით რაც `payment-result`-ზე:
 * სხვას აქ საქმე არ აქვს, ხოლო ღია მისამართი ბანკის API-ს ჩვენი
 * გასაღებით ყველას გაუხსნიდა.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { id } = await params;
  const snap = await adminDb.collection(COLLECTIONS.orders).doc(id).get();
  if (!snap.exists) {
    return NextResponse.json({ error: "შეკვეთა ვერ მოიძებნა" }, { status: 404 });
  }
  const order = snap.data() as Order;
  if (order.customerUid !== uid) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  /* უკვე დასრულებულს ან ბანკში არგახსნილს (სატესტო რეჟიმი) ბანკთან
     საკითხავი არაფერი აქვს. */
  if (order.paymentStatus !== "pending" || !order.bogOrderId) {
    return NextResponse.json({ paymentStatus: order.paymentStatus });
  }

  try {
    const details = await fetchBogOrder(order.bogOrderId);
    const status = await settle(details);
    return NextResponse.json({ paymentStatus: status ?? order.paymentStatus });
  } catch (error) {
    console.error("BOG_VERIFY_FAILED", id, error);
    /* შეცდომა არ ნიშნავს, რომ გადახდა ჩავარდა: callback ისედაც მოვა.
       გვერდი „მუშავდება"-ზე რჩება და ხელახლა ცდის. */
    return NextResponse.json({ paymentStatus: order.paymentStatus });
  }
}
