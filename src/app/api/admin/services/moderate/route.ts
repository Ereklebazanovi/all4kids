import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { ServiceModerationError, moderateService } from "@/lib/server/services";

/** მიზეზის ჭერი: ვენდორი მას შეტყობინებაშიც კითხულობს */
const MAX_REASON = 500;

/**
 * სერვისის დამტკიცება ან უარყოფა.
 *
 * პროდუქტის მოდერაციის სარკე. სერვერზეა, რომ ვენდორმა შედეგი გაიგოს:
 * სხვისთვის შეტყობინების ჩაწერა კლიენტს არ შეუძლია.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { serviceId, action, reason } = (await request
    .json()
    .catch(() => ({}))) as {
    serviceId?: string;
    action?: string;
    reason?: string;
  };

  if (!serviceId || (action !== "approve" && action !== "reject")) {
    return NextResponse.json(
      { error: "სერვისი ან მოქმედება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    const { status } = await moderateService(
      serviceId,
      action,
      reason?.trim().slice(0, MAX_REASON)
    );
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    if (error instanceof ServiceModerationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("moderateService failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
