import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { FaqError, saveFaq } from "@/lib/server/faq";
import { isSuperAdmin } from "@/lib/server/roles";

/** FAQ მეგზურის ტექსტების შენახვა მხოლოდ ადმინისტრატორისთვის */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);

  try {
    await saveFaq(body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof FaqError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("saveFaq failed", error);
    return NextResponse.json(
      { error: "FAQ ვერ შეინახა. გადაამოწმეთ კავშირი და სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
