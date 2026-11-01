import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { CancelError, setSubOrderStatus } from "@/lib/server/orders";
import type { FulfillmentStatus } from "@/types";

/** რომელი სტატუსის დაყენება შეუძლია ვენდორს. `cancelled` მხოლოდ ადმინზეა. */
const ALLOWED: Exclude<FulfillmentStatus, "cancelled">[] = [
  "new",
  "confirmed",
  "shipped",
  "delivered",
];

/**
 * ქვე-შეკვეთის სტატუსი.
 *
 * ადრე ვენდორი ამას პირდაპირ Firestore-ში წერდა. „ჩაბარებულად" მონიშვნა
 * ახლა ფულის ოპერაციაა: მისგან ითვლება მყიდველის დაბრუნების ვადაც და
 * ვენდორის თანხის მომწიფებაც, ამიტომ თარიღს სერვერი წერს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { orderId, vendorId, status } = (await request
    .json()
    .catch(() => ({}))) as {
    orderId?: string;
    vendorId?: string;
    status?: string;
  };

  if (!orderId || !vendorId) {
    return NextResponse.json({ error: "შეკვეთა მითითებული არ არის" }, { status: 400 });
  }
  if (!ALLOWED.includes(status as Exclude<FulfillmentStatus, "cancelled">)) {
    return NextResponse.json({ error: "სტატუსი არასწორია" }, { status: 400 });
  }

  /* ვენდორის id მფლობელის uid-ია, ანუ თავისი შეკვეთა მხოლოდ თავად შეუძლია
     გადაიყვანოს. ადმინს ეს უფლება ცალკე აქვს, რომ ვენდორის ნაცვლად
     შესწორება შესაძლებელი იყოს.

     ადმინობა ცალკე ცვლადში იწერება, რადგან ის მხოლოდ წვდომას არ წყვეტს:
     ეტაპების რიგი ვენდორზე ვრცელდება, შემსწორებელზე კი არა. */
  const asAdmin = uid !== vendorId && (await isSuperAdmin(uid));
  if (uid !== vendorId && !asAdmin) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  try {
    const written = await setSubOrderStatus(
      orderId,
      vendorId,
      status as Exclude<FulfillmentStatus, "cancelled">,
      { asAdmin }
    );
    return NextResponse.json({ ok: true, ...written });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("setSubOrderStatus failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
