import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import {
  getPayoutPreviews,
  PayoutError,
  recordPayout,
} from "@/lib/server/payouts";

/** გადასარიცხების მზა სია */
export async function GET(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  try {
    // { previews, truncated }: შეკვეცილი სია ღიად უნდა ითქვას
    return NextResponse.json(await getPayoutPreviews());
  } catch (error) {
    console.error("getPayoutPreviews failed", error);
    return NextResponse.json({ error: "სია ვერ ჩაიტვირთა" }, { status: 500 });
  }
}

/** გადარიცხვის დაფიქსირება */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { vendorId, note } = (await request.json().catch(() => ({}))) as {
    vendorId?: string;
    note?: string;
  };
  if (!vendorId) {
    return NextResponse.json({ error: "ვენდორი მითითებული არ არის" }, { status: 400 });
  }

  try {
    const payout = await recordPayout(vendorId, uid, note?.trim() || undefined);
    return NextResponse.json({ payout });
  } catch (error) {
    if (error instanceof PayoutError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("recordPayout failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
