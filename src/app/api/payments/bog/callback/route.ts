import { NextResponse } from "next/server";
import { verifyCallback } from "@/lib/bog-wire.mjs";
import { settle, type BogOrderDetails } from "@/lib/server/bog";

/**
 * საქართველოს ბანკის callback: გადახდა დასრულდა.
 *
 * ეს ერთადერთი მისამართია პროექტში, რომელიც ფულს ჩვენი მომხმარებლის
 * ავტორიზაციის გარეშე ცვლის, ამიტომ მისი ბარიერი ხელმოწერაა და მეტი
 * არაფერი. ხელმოწერა ნედლ ტექსტზე მოწმდება, `JSON.parse`-მდე: გარჩევა
 * და უკან აწყობა ველების რიგსა და რიცხვების ფორმას ცვლის, ანუ ნამდვილი
 * callback ჩავარდებოდა.
 *
 * სტატუსები:
 * - 401: ხელმოწერა არ ემთხვევა. ბანკი ასეთს არასდროს აგზავნის, ანუ ეს
 *   ან ყალბია, ან ბანკმა გასაღები შეცვალა (იხ. `BOG_PUBLIC_KEY`).
 * - 200 ყველა დანარჩენზე, მათ შორის უცნობ შეკვეთაზეც. ბანკისთვის 200
 *   ნიშნავს „მივიღე", ხოლო შეცდომის დაბრუნება მას ხელახლა გაგზავნას
 *   აიძულებდა იმაზე, რისი გამოსწორებაც მეორე ცდით ვერ მოხდება. მიზეზი
 *   ლოგში იწერება სახელით (`BOG_*`).
 * - 500 მხოლოდ ჩვენს შიდა ჩავარდნაზე (ბაზა მიუწვდომელია): მაშინ ხელახლა
 *   გაგზავნა სწორედ ის არის, რაც გვჭირდება.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  const signature = request.headers.get("callback-signature");

  if (!verifyCallback(raw, signature)) {
    console.error("BOG_BAD_SIGNATURE", raw.length, Boolean(signature));
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let payload: { event?: string; body?: BogOrderDetails };
  try {
    payload = JSON.parse(raw);
  } catch {
    console.error("BOG_BAD_JSON");
    return NextResponse.json({ ok: true });
  }

  if (payload.event !== "order_payment" || !payload.body) {
    return NextResponse.json({ ok: true });
  }

  try {
    await settle(payload.body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("BOG_SETTLE_FAILED", payload.body.external_order_id, error);
    return NextResponse.json({ error: "temporary failure" }, { status: 500 });
  }
}
