import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { RevisionError, listRevisions, type ListingKind } from "@/lib/server/listing-revisions";
import { moderateProductChanges } from "@/lib/server/products";
import { moderateServiceChanges } from "@/lib/server/services";

/** მიზეზის ჭერი, იგივე, რაც ნივთის უარყოფაზე */
const MAX_REASON = 500;

function kindOf(value: unknown): ListingKind | null {
  return value === "products" || value === "services" ? value : null;
}

async function admitted(request: Request): Promise<boolean> {
  const uid = await getUidFromRequest(request);
  return !!uid && (await isSuperAdmin(uid));
}

/**
 * დამტკიცებული ნივთების ცვლილებები, რომლებიც შემოწმებას ელოდება.
 *
 * საიტზე მდგარი და შეთავაზებული ვერსია ერთად მოდის, რომ ადმინმა ნახოს, რა
 * შეიცვალა. კოლექცია ბრაუზერისთვის დახურულია (იხ. `listing-revisions.ts`).
 */
export async function GET(request: Request) {
  if (!(await admitted(request))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }
  const url = new URL(request.url);
  const kind = kindOf(url.searchParams.get("kind"));
  if (!kind) {
    return NextResponse.json({ error: "ჩანაწერის ტიპი მითითებული არ არის" }, { status: 400 });
  }
  const vendorId = url.searchParams.get("vendorId") || undefined;
  return NextResponse.json({ rows: await listRevisions(kind, vendorId) });
}

/** ცვლილების დადასტურება ან უარყოფა */
export async function POST(request: Request) {
  if (!(await admitted(request))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }
  const { kind: rawKind, listingId, action, reason } = (await request.json().catch(() => ({}))) as {
    kind?: string;
    listingId?: string;
    action?: string;
    reason?: string;
  };
  const kind = kindOf(rawKind);
  if (!kind || !listingId || (action !== "approve" && action !== "reject")) {
    return NextResponse.json({ error: "ცვლილება ან მოქმედება მითითებული არ არის" }, { status: 400 });
  }

  if (action === "reject" && !reason?.trim()) {
    return NextResponse.json({ error: "უარის მიზეზი სავალდებულოა" }, { status: 400 });
  }

  try {
    const moderate = kind === "products" ? moderateProductChanges : moderateServiceChanges;
    await moderate(listingId, action, reason?.trim().slice(0, MAX_REASON));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof RevisionError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("moderate listing changes failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა. სცადეთ ხელახლა." }, { status: 500 });
  }
}
