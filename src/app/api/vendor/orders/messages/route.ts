import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { postMessage, readThread, threadFailure } from "@/lib/server/request-threads";

/**
 * მაღაზიის მიმოწერა მოთხოვნაზე: წაკითხვა და წერა.
 *
 * მიმოწერა ბრაუზერისთვის დახურულია (`firestore.rules`), ამიტომ პანელი
 * მას აქედან კითხულობს. მაღაზია მხოლოდ საკუთარ ნაწილს ხედავს: ვენდორის
 * id მფლობელის uid-ია, ხოლო ნაწილის დოკუმენტი სწორედ ამ id-ით არის
 * დასახელებული, ანუ სხვისი ნაწილის მოთხოვნა უბრალოდ 403-ია.
 */
async function vendorFrom(request: Request, vendorId: string | null | undefined) {
  const uid = await getUidFromRequest(request);
  if (!uid) return { error: NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 }) };
  if (!vendorId || uid !== vendorId) {
    return { error: NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 }) };
  }
  return { uid };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get("orderId");
  const vendorId = url.searchParams.get("vendorId");
  const auth = await vendorFrom(request, vendorId);
  if (auth.error) return auth.error;
  if (!orderId || !vendorId) {
    return NextResponse.json({ error: "შეკვეთა მითითებული არ არის" }, { status: 400 });
  }

  try {
    const view = await readThread(orderId, vendorId);
    if (!view) return NextResponse.json({ error: "შეკვეთა ვერ მოიძებნა" }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    return threadFailure(error, "vendor thread read");
  }
}

export async function POST(request: Request) {
  const { orderId, vendorId, text, photos } = (await request.json().catch(() => ({}))) as {
    orderId?: string;
    vendorId?: string;
    text?: string;
    photos?: unknown;
  };
  const auth = await vendorFrom(request, vendorId);
  if (auth.error) return auth.error;
  if (!orderId || !vendorId) {
    return NextResponse.json({ error: "შეკვეთა მითითებული არ არის" }, { status: 400 });
  }

  try {
    return NextResponse.json(await postMessage(orderId, vendorId, "vendor", auth.uid, text, photos));
  } catch (error) {
    return threadFailure(error, "vendor message");
  }
}
