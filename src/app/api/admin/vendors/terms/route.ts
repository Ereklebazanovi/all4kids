import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { getPlatformSettings } from "@/lib/server/settings";
import { setVendorTerms, VendorStatusError } from "@/lib/server/vendors";

/** ცარიელი ველი `null`-ია, ტექსტი კი რიცხვად იქცევა და შემოწმდება */
function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  return Number(value);
}

/**
 * ვენდორის ინდივიდუალური პირობები ადმინისგან.
 *
 * ბრაუზერიდან გადმოვიდა ორი მიზეზით: ვენდორს უნდა შეატყობინოს, ხოლო
 * მიტანა უნდა ჩაიწეროს იქ, საიდანაც checkout კითხულობს (j6-admin AD5).
 * პასუხში შენახული პირობებია, და ადმინის ბარათი სწორედ მათ აჩვენებს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    vendorId?: string;
    commissionPercent?: unknown;
    delivery?: { tbilisi?: unknown; regions?: unknown } | null;
  };
  if (!body.vendorId) {
    return NextResponse.json({ error: "ვენდორი მითითებული არ არის" }, { status: 400 });
  }

  try {
    const settings = await getPlatformSettings();
    const terms = await setVendorTerms(
      body.vendorId,
      {
        commissionPercent: numberOrNull(body.commissionPercent),
        ...(body.delivery
          ? {
              delivery: {
                tbilisi: numberOrNull(body.delivery.tbilisi),
                regions: numberOrNull(body.delivery.regions),
              },
            }
          : {}),
      },
      settings.maxDeliveryFee
    );
    return NextResponse.json({ ok: true, terms });
  } catch (error) {
    if (error instanceof VendorStatusError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("setVendorTerms failed", error);
    return NextResponse.json({ error: "პირობები ვერ შეინახა" }, { status: 500 });
  }
}
