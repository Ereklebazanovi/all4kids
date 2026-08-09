import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { CancelError, requestReturn } from "@/lib/server/orders";

/** მიზეზის ჭერი: ადმინი მას სიაში კითხულობს, რომანი იქ არავის სჭირდება */
const MAX_REASON = 500;

/**
 * მყიდველის დაბრუნების მოთხოვნა კონკრეტული ვენდორის ნაწილზე.
 *
 * API-ზე გადის და არა პირდაპირ Firestore-ში, ორი მიზეზით: ვადა და თარიღი
 * ორივე სერვერისაა. კლიენტს რომ ეს ველები დაეწერა, 14 დღიანი ვადა მყიდველის
 * ბრაუზერის საათზე იდგებოდა.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { id } = await params;
  const { vendorId, reason } = (await request.json().catch(() => ({}))) as {
    vendorId?: string;
    reason?: string;
  };

  if (!vendorId) {
    return NextResponse.json(
      { error: "რომელ ნაწილს აბრუნებთ, მითითებული არ არის" },
      { status: 400 }
    );
  }

  const text = (reason ?? "").trim();
  if (!text) {
    return NextResponse.json(
      { error: "მიუთითეთ დაბრუნების მიზეზი" },
      { status: 400 }
    );
  }

  try {
    await requestReturn(id, vendorId, uid, text.slice(0, MAX_REASON));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("requestReturn failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
