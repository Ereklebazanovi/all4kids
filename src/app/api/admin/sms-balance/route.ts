import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { getSmsBalance, SMS_LOW_BALANCE, smsMode } from "@/lib/server/sms";

/**
 * დარჩენილი SMS-ები ადმინის მიმოხილვისთვის.
 *
 * ბალანსი smsoffice.ge-დან ცოცხლად იკითხება, ბაზაში არ ინახება: ეს ერთი
 * HTTP მოთხოვნაა და Firestore-ს არ ეხება. გასაღები სერვერზე რჩება, ამიტომ
 * ბრაუზერი პირდაპირ პროვაიდერს ვერ ჰკითხავს.
 */
export async function GET(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const balance = await getSmsBalance();
  return NextResponse.json(
    {
      balance,
      mode: smsMode(),
      low: balance !== null && balance < SMS_LOW_BALANCE,
      threshold: SMS_LOW_BALANCE,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
