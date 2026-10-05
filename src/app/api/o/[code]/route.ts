import { NextResponse } from "next/server";
import {
  CancelError,
  requestCancelByBuyer,
  requestReturn,
} from "@/lib/server/orders";
import { resolveOrderLink } from "@/lib/server/order-links";

/** მიზეზის ჭერი, იგივე, რაც `/api/orders/[id]/return`-ზე */
const MAX_REASON = 500;

/**
 * მოთხოვნა შეკვეთის პირადი ბმულიდან: გაუქმება ან დაბრუნება.
 *
 * ავტორიზაცია თავად ბმულია: კოდი მხოლოდ მყიდველის SMS-სა და წერილში
 * მიდის. შესვლა განზრახ არ მოითხოვება, რადგან სწორედ შესვლის
 * შეუძლებლობაა ის, რასაც ეს ბმული ხურავს.
 *
 * რისკი ცნობილია და მისაღებია: ვისაც ბმული გადაუგზავნეს, მოთხოვნასაც
 * გაგზავნის. მაგრამ ფულს ვერ წაიღებს: თანხა მხოლოდ იმ ბარათზე ბრუნდება,
 * საიდანაც გადაიხადეს, და მხოლოდ ადმინის დადასტურებით.
 *
 * POST და არა ბმულის გახსნა: ფოსტის სერვისები ბმულებს ზოგჯერ თავად
 * ხსნიან უსაფრთხოების შესამოწმებლად, ანუ GET-ს მოქმედება არ უნდა ჰქონდეს.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  const { code } = await params;
  const orderId = await resolveOrderLink(code);
  if (!orderId) {
    return NextResponse.json(
      { error: "ბმული არასწორია. გახსენით ის ზუსტად ისე, როგორც SMS-ში ან წერილში წერია." },
      { status: 404 }
    );
  }

  const { action, vendorId, reason } = (await request.json().catch(() => ({}))) as {
    action?: string;
    vendorId?: string;
    reason?: string;
  };
  if (!vendorId || (action !== "cancel" && action !== "return")) {
    return NextResponse.json(
      { error: "რომელ ნაწილს ეხება მოთხოვნა, მითითებული არ არის" },
      { status: 400 }
    );
  }

  const text = (reason ?? "").trim().slice(0, MAX_REASON);
  if (!text) {
    return NextResponse.json({ error: "მიუთითეთ მიზეზი" }, { status: 400 });
  }

  try {
    if (action === "cancel") {
      await requestCancelByBuyer(orderId, vendorId, null, text);
    } else {
      await requestReturn(orderId, vendorId, null, text);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CancelError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("order link request failed", action, error);
    return NextResponse.json(
      { error: "მოთხოვნა ვერ გაიგზავნა. სცადეთ ხელახლა ან დაგვირეკეთ." },
      { status: 500 }
    );
  }
}
