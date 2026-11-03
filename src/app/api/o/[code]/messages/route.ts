import { NextResponse } from "next/server";
import { resolveOrderLink } from "@/lib/server/order-links";
import { postMessage, threadFailure } from "@/lib/server/request-threads";

/**
 * მყიდველის წერილი მიმოწერაში, შეკვეთის პირადი ბმულიდან.
 *
 * ავტორიზაცია თავად ბმულია, ზუსტად ისე, როგორც მოთხოვნის გაგზავნაზე
 * (`/api/o/[code]`): სტუმარს სხვა გასაღები არ აქვს. ვისაც ბმული
 * გადაუგზავნეს, ისიც დაწერს, და ეს მისაღებია: წერილი ფულს არ ამოძრავებს,
 * ბოროტად გამოყენებას კი წერილების ჭერი ზღუდავს (`MAX_MESSAGES`).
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

  const { vendorId, text, photos } = (await request.json().catch(() => ({}))) as {
    vendorId?: string;
    text?: string;
    photos?: unknown;
  };
  if (!vendorId) {
    return NextResponse.json({ error: "რომელ ნაწილს ეხება წერილი, მითითებული არ არის" }, { status: 400 });
  }

  try {
    const view = await postMessage(orderId, vendorId, "buyer", null, text, photos);
    // ფოსტის ნიშანი მყიდველს არ სჭირდება: ის მაღაზიისა და ადმინისთვისაა
    return NextResponse.json({ messages: view.messages, open: view.open });
  } catch (error) {
    return threadFailure(error, "buyer message");
  }
}
