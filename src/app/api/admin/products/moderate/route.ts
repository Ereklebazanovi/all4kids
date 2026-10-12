import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { ModerationError, moderateProduct } from "@/lib/server/products";

/** მიზეზის ჭერი: ვენდორი მას შეტყობინებაშიც კითხულობს */
const MAX_REASON = 500;

/**
 * პროდუქტის დამტკიცება ან უარყოფა.
 *
 * ადრე ეს ადმინის ბრაუზერიდან პირდაპირ Firestore-ში იწერებოდა. სერვერზე
 * გადმოვიდა, რომ ვენდორმა შედეგი გაიგოს: სხვისთვის შეტყობინების ჩაწერა
 * კლიენტს არ შეუძლია. ბრენდის ჩაწერაც აქ გადმოვიდა და ერთი ჩამწერი დარჩა.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { productId, action, reason } = (await request
    .json()
    .catch(() => ({}))) as {
    productId?: string;
    action?: string;
    reason?: string;
  };

  if (!productId || (action !== "approve" && action !== "reject")) {
    return NextResponse.json(
      { error: "პროდუქტი ან მოქმედება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    const { status } = await moderateProduct(
      productId,
      action,
      reason?.trim().slice(0, MAX_REASON)
    );
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    if (error instanceof ModerationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("moderateProduct failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
