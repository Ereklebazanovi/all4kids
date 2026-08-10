import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import {
  approveVendor,
  setVendorStatus,
  VendorStatusError,
} from "@/lib/server/vendors";
import type { VendorStatus } from "@/types";

/** მიზეზის ჭერი: ვენდორი მას შეტყობინებაშიც კითხულობს */
const MAX_REASON = 500;

/**
 * ვენდორის დამტკიცება, უარყოფა ან შეჩერება.
 *
 * კლიენტიდან გადმოვიდა, რომ ვენდორმა შედეგი გაიგოს: სხვისთვის შეტყობინების
 * ჩაწერა ბრაუზერს არ შეუძლია. აქვე დაემატა ისიც, რომ დამტკიცება მფლობელის
 * როლს ცვლის, ანუ პრივილეგიას აწევს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { vendorId, status, reason } = (await request
    .json()
    .catch(() => ({}))) as {
    vendorId?: string;
    status?: VendorStatus;
    reason?: string;
  };

  const allowed: VendorStatus[] = ["approved", "rejected", "suspended"];
  if (!vendorId || !status || !allowed.includes(status)) {
    return NextResponse.json(
      { error: "ვენდორი ან სტატუსი მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    const affected =
      status === "approved"
        ? await approveVendor(vendorId)
        : await setVendorStatus(
            vendorId,
            status,
            reason?.trim().slice(0, MAX_REASON)
          );
    return NextResponse.json({ ok: true, affected });
  } catch (error) {
    if (error instanceof VendorStatusError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("vendor status failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
