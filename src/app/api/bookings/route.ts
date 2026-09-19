import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import {
  BookingError,
  BookingLimitError,
  createBooking,
} from "@/lib/server/bookings";
import { PHONE_ERROR, isValidPhone, phoneDigits } from "@/lib/phone";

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
  // შემოწმება ნედლზე, შენახვა ციფრებზე (იხ. `isValidPhone`-ის კომენტარი)
  const rawPhone = body.customerPhone ?? "";
  const customerPhone = phoneDigits(rawPhone);

  if (!serviceId || !customerName || !customerPhone) {
    return NextResponse.json(
      { error: "შეავსეთ სახელი და ტელეფონის ნომერი" },
      { status: 400 }
    );
  }

  /* ჯავშანი ლიდია: ვენდორი მხოლოდ ამ ნომრით მისწვდება მშობელს, ანუ
     არასწორი ციფრი აქ მთელ ჯავშანს აზრს უკარგავს. */
  if (!isValidPhone(rawPhone)) {
    return NextResponse.json({ error: PHONE_ERROR }, { status: 400 });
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
    /* ჭერი ცალკე სტატუსით: 400 „შენ არასწორად შეავსე"-ს ნიშნავს, აქ კი
       ფორმა სწორია და მხოლოდ რაოდენობაა ბევრი. ტექსტი ორივე შემთხვევაში
       ერთნაირად ჩანს ფორმაში, სტატუსი კი ჟურნალში მიზეზს არჩევს. */
    if (error instanceof BookingLimitError) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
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
