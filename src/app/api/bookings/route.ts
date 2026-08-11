import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { BookingError, createBooking } from "@/lib/server/bookings";

/**
 * ჯავშნის მოთხოვნის შექმნა.
 *
 * სერვერზეა, რადგან ვენდორს შეტყობინება უნდა მიუვიდეს: სხვისთვის
 * შეტყობინების ჩაწერა კლიენტს არ შეუძლია. სწორედ ამიტომ `firestore.rules`
 * ამ კოლექციაში ჩაწერას კლიენტს საერთოდ არ აძლევს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    serviceId?: string;
    customerName?: string;
    customerPhone?: string;
    note?: string;
  };

  const serviceId = body.serviceId?.trim();
  const customerName = body.customerName?.trim();
  const customerPhone = body.customerPhone?.trim();

  if (!serviceId || !customerName || !customerPhone) {
    return NextResponse.json(
      { error: "შეავსეთ სახელი და ტელეფონის ნომერი" },
      { status: 400 }
    );
  }

  try {
    const id = await createBooking(uid, {
      serviceId,
      customerName,
      customerPhone,
      note: body.note?.trim() || undefined,
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("createBooking failed", error);
    return NextResponse.json(
      { error: "მოთხოვნის გაგზავნა ვერ მოხერხდა" },
      { status: 500 }
    );
  }
}
