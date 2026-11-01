import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { PayoutAccountError, setPayoutAccount } from "@/lib/server/vendors";

/**
 * მაღაზიის საბანკო ანგარიშის ჩაწერა.
 *
 * ერთადერთი გზაა: `firestore.rules` ამ ველს ბრაუზერისთვის კეტავს, რომ
 * ცვლილება ყოველთვის `setPayoutAccount`-ზე გავიდეს და ადმინმაც და
 * მფლობელმაც გაიგონ. მაღაზიის id მფლობელის uid-ია, ანუ სხვისი ანგარიშის
 * შეცვლა ამ გზით შეუძლებელია: მოთხოვნაში id საერთოდ არ მოდის.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    iban?: unknown;
    accountHolder?: unknown;
  };

  try {
    const result = await setPayoutAccount(uid, {
      iban: body.iban,
      accountHolder: body.accountHolder,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PayoutAccountError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("setPayoutAccount failed", error);
    return NextResponse.json(
      { error: "საბანკო ანგარიში ვერ შეინახა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
