import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { getVendorPayoutSummary } from "@/lib/server/payouts";

/**
 * ვენდორის „შემდეგი გადარიცხვა", სერვერზე დათვლილი.
 *
 * ბრაუზერში არ ითვლება, რადგან ის ზუსტად იმ ფუნქციით უნდა დაითვალოს, რითაც
 * ადმინის გადარიცხვების სია (`settleDebt`). ორმა ცალკე ფორმულამ ვენდორს 180
 * აჩვენა, როცა ადმინი 90-ს გზავნიდა.
 */
export async function GET(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  // ვენდორის id მფლობელის uid-ია, ანუ ვენდორი მხოლოდ საკუთარს ხედავს
  try {
    return NextResponse.json(await getVendorPayoutSummary(uid));
  } catch (error) {
    console.error("getVendorPayoutSummary failed", error);
    return NextResponse.json(
      { error: "ფინანსები ვერ ჩაიტვირთა. განაახლეთ გვერდი." },
      { status: 500 }
    );
  }
}
