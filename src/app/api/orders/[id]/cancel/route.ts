import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { CancelError, requestCancelByBuyer } from "@/lib/server/orders";

/** მიზეზის ჭერი, იგივე, რაც დაბრუნებაზე */
const MAX_REASON = 500;

/**
 * მყიდველის გაუქმების მოთხოვნა `/orders`-დან, ამანათის გაგზავნამდე.
 *
 * იგივე ნაბიჯია, რაც შეკვეთის პირად ბმულზე (`/api/o/[code]`), ოღონდ
 * ავტორიზაცია ანგარიშია და არა კოდი. ორივე `requestCancelByBuyer`-ში
 * შედის, ანუ წესი ერთია.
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
      { error: "რომელ ნაწილს აუქმებთ, მითითებული არ არის" },
      { status: 400 }
    );
  }

  const text = (reason ?? "").trim().slice(0, MAX_REASON);
  if (!text) {
    return NextResponse.json({ error: "მიუთითეთ გაუქმების მიზეზი" }, { status: 400 });
  }

  try {
    await requestCancelByBuyer(id, vendorId, uid, text);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("requestCancelByBuyer failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
