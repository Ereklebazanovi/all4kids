import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { applyPaymentResult } from "@/lib/server/orders";
import type { Order } from "@/types";

/**
 * სატესტო გადახდის დადასტურება, ბანკის callback-ის იმიტაცია.
 *
 * ჩართულია მხოლოდ `PAYMENT_TEST_MODE=true`-ზე. ბანკის რეჟიმში მის ადგილს
 * ხელმოწერილი callback (`/api/payments/bog/callback`) და დაბრუნების
 * გვერდის გადამოწმება (`/api/orders/[id]/verify`) იკავებს. რჩება e2e
 * შემოწმებებისთვის, რომლებსაც ბარათი არ აქვთ.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (process.env.PAYMENT_TEST_MODE !== "true") {
    return NextResponse.json(
      { error: "სატესტო გადახდა გათიშულია" },
      { status: 403 }
    );
  }

  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { id } = await params;
  const snap = await adminDb.collection(COLLECTIONS.orders).doc(id).get();
  if (!snap.exists) {
    return NextResponse.json({ error: "შეკვეთა ვერ მოიძებნა" }, { status: 404 });
  }
  // მხოლოდ შეკვეთის ავტორს შეუძლია საკუთარი სატესტო გადახდის დადასტურება
  if ((snap.data() as Order).customerUid !== uid) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { success } = (await request.json().catch(() => ({}))) as {
    success?: boolean;
  };

  try {
    await applyPaymentResult(id, success === true, `TEST-${Date.now()}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("payment-result failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
