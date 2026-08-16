import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import {
  removePushSubscription,
  savePushSubscription,
} from "@/lib/server/push-store";

/**
 * ტელეფონის შეტყობინებების ჩართვა და გამორთვა.
 *
 * სერვერზეა და არა კლიენტიდან, ორი მიზეზით. გამოწერა `firestore.rules`-ში
 * დახურულ ქვეკოლექციაში იწერება, ისევე როგორც შეტყობინებები, ანუ
 * ბრაუზერს იქ ჩაწერა არ შეუძლია. და ველების შემოწმება აქ ხდება: ბრაუზერის
 * `PushSubscription` სამ ველს გვაძლევს და სამივე აუცილებელია, თორემ
 * გაგზავნა მოგვიანებით ჩუმად ჩავარდება.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
  };

  const endpoint = body.endpoint?.trim();
  const p256dh = body.keys?.p256dh?.trim();
  const auth = body.keys?.auth?.trim();

  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json(
      { error: "გამოწერის მონაცემები არასრულია" },
      { status: 400 }
    );
  }

  /* მისამართი push სერვისისა უნდა იყოს და არა თვითნებური. ამის გარეშე
     ჩვენი სერვერი უცხო მისამართზე მოთხოვნის გამგზავნად იქცეოდა. */
  let origin: string;
  try {
    origin = new URL(endpoint).origin;
  } catch {
    return NextResponse.json({ error: "მისამართი არასწორია" }, { status: 400 });
  }
  if (!origin.startsWith("https://")) {
    return NextResponse.json({ error: "მისამართი არასწორია" }, { status: 400 });
  }

  try {
    await savePushSubscription(uid, { endpoint, p256dh, auth });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("savePushSubscription failed", error);
    return NextResponse.json(
      { error: "შეტყობინებების ჩართვა ვერ მოხერხდა" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { endpoint?: string };
  const endpoint = body.endpoint?.trim();
  if (!endpoint) {
    return NextResponse.json({ error: "მისამართი აკლია" }, { status: 400 });
  }

  try {
    await removePushSubscription(uid, endpoint);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("removePushSubscription failed", error);
    return NextResponse.json(
      { error: "გამორთვა ვერ მოხერხდა" },
      { status: 500 }
    );
  }
}
