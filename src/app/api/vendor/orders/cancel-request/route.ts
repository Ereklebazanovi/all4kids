import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import {
  CancelError,
  requestCancelBySeller,
  withdrawCancelBySeller,
} from "@/lib/server/orders";

/** მიზეზის ჭერი: ადმინი მას რიგში კითხულობს */
const MAX_REASON = 500;

/**
 * ვენდორი გაუქმებას ითხოვს, ადმინი ატარებს.
 *
 * ადრე ეს კლიენტიდან პირდაპირ Firestore-ში იწერებოდა. API-ზე გადმოვიდა,
 * რომ მოთხოვნამ ადმინს შეტყობინება დაუტოვოს: სხვისი შეტყობინების ჩაწერა
 * კლიენტს არ შეუძლია და არც უნდა შეეძლოს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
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
      { error: "შეკვეთა მითითებული არ არის" },
      { status: 400 }
    );
  }

  // ვენდორის id მფლობელის uid-ია. ადმინს იგივე ცალკე შეუძლია.
  if (uid !== vendorId && !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const text = (reason ?? "").trim();
  if (!text) {
    return NextResponse.json(
      { error: "მიუთითეთ გაუქმების მიზეზი" },
      { status: 400 }
    );
  }

  try {
    await requestCancelBySeller(orderId, vendorId, text.slice(0, MAX_REASON));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("requestCancelBySeller failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}

/**
 * ვენდორი საკუთარ მოთხოვნას ხსნის და შეკვეთას მაინც გააგზავნის.
 *
 * ადმინს მაღაზიის მოთხოვნაზე უარი აღარ შეუძლია, ანუ გადაფიქრების გზა
 * ვენდორის ხელშია. მყიდველს, რომელსაც უკვე ეცნობა „ვერ გამოგიგზავნით",
 * `withdrawCancelBySeller` საპირისპიროს ატყობინებს.
 */
export async function DELETE(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { orderId, vendorId } = (await request.json().catch(() => ({}))) as {
    orderId?: string;
    vendorId?: string;
  };
  if (!orderId || !vendorId) {
    return NextResponse.json(
      { error: "შეკვეთა მითითებული არ არის" },
      { status: 400 }
    );
  }
  if (uid !== vendorId && !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  try {
    await withdrawCancelBySeller(orderId, vendorId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("withdrawCancelBySeller failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
