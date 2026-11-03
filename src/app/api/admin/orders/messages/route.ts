import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { postMessage, readThread, threadFailure } from "@/lib/server/request-threads";

/**
 * ადმინის მიმოწერა მოთხოვნაზე: წაკითხვა და წერა.
 *
 * წერილს ადმინის uid ინახება (`authors`), მყიდველი და მაღაზია კი
 * „all4kids"-ს ხედავენ: ისინი პლატფორმას ესაუბრებიან და არა კონკრეტულ
 * თანამშრომელს.
 */
async function adminFrom(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return { error: NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 }) };
  }
  return { uid };
}

export async function GET(request: Request) {
  const auth = await adminFrom(request);
  if (auth.error) return auth.error;
  const url = new URL(request.url);
  const orderId = url.searchParams.get("orderId");
  const vendorId = url.searchParams.get("vendorId");
  if (!orderId || !vendorId) {
    return NextResponse.json({ error: "შეკვეთა მითითებული არ არის" }, { status: 400 });
  }

  try {
    const view = await readThread(orderId, vendorId);
    if (!view) return NextResponse.json({ error: "შეკვეთა ვერ მოიძებნა" }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    return threadFailure(error, "admin thread read");
  }
}

export async function POST(request: Request) {
  const auth = await adminFrom(request);
  if (auth.error) return auth.error;
  const { orderId, vendorId, text, photos } = (await request.json().catch(() => ({}))) as {
    orderId?: string;
    vendorId?: string;
    text?: string;
    photos?: unknown;
  };
  if (!orderId || !vendorId) {
    return NextResponse.json({ error: "შეკვეთა მითითებული არ არის" }, { status: 400 });
  }

  try {
    return NextResponse.json(await postMessage(orderId, vendorId, "admin", auth.uid, text, photos));
  } catch (error) {
    return threadFailure(error, "admin message");
  }
}
