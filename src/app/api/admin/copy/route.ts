import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { CopyError, saveSiteCopy } from "@/lib/server/copy";

/**
 * მთავარი ტექსტების შენახვა (ROADMAP C3).
 *
 * წაკითხვა ადმინის ფორმისთვის პირდაპირ Firestore-იდან ხდება
 * (`settings/{docId}` საჯაროდ იკითხება), ჩაწერას კი სერვერი ატარებს ორი
 * მიზეზით: `refreshCopy()` მხოლოდ სერვერზე გამოძახებადია, და მოთხოვნა
 * აქ ვალიდირდება სახელობითაც, არა მხოლოდ ტიპით.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);

  try {
    await saveSiteCopy(body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CopyError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("saveSiteCopy failed", error);
    return NextResponse.json({ error: "ტექსტები ვერ შეინახა" }, { status: 500 });
  }
}
