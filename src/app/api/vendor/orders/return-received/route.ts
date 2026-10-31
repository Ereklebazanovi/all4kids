import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { CancelError, confirmReturnBySeller } from "@/lib/server/orders";

/**
 * მაღაზია ადასტურებს, რომ დაბრუნებული ნივთი მიიღო.
 *
 * მხოლოდ თავად მაღაზიას შეუძლია, ადმინს არა: სწორედ ესაა აზრი, რომ დასტური
 * გამყიდველისგან მოდიოდეს და არა ადმინისგან (დამკვეთის შენიშვნა,
 * 30.10.2026). ადმინს თავისი გზა აქვს, მიზეზის ჩაწერით
 * (`overrideReason`, `/api/admin/orders/cancellations`).
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { orderId, vendorId, condition, note } = (await request.json().catch(() => ({}))) as {
    orderId?: string;
    vendorId?: string;
    condition?: string;
    note?: string;
  };

  if (!orderId || !vendorId) {
    return NextResponse.json({ error: "შეკვეთა მითითებული არ არის" }, { status: 400 });
  }
  // ვენდორის id მფლობელის uid-ია
  if (uid !== vendorId) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }
  if (condition !== "ok" && condition !== "damaged") {
    return NextResponse.json({ error: "მიუთითეთ ნივთის მდგომარეობა" }, { status: 400 });
  }

  try {
    await confirmReturnBySeller(orderId, vendorId, { condition, note: note ?? "" });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("confirmReturnBySeller failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
