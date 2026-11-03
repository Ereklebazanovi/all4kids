import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { readOwnRevision } from "@/lib/server/listing-revisions";
import { updateVendorProduct } from "@/lib/server/products";

/**
 * შემოწმების მომლოდინე ცვლილება, ფორმის შესავსებად.
 *
 * ფორმა ამით იხსნება და არა საიტის ვერსიით: სხვაგვარად ვენდორი მარტო ფასს
 * შეცვლიდა, შეინახავდა, და ძველი შიგთავსი მის ახალ ცვლილებას ჩუმად
 * წაშლიდა. კოლექცია ბრაუზერისთვის დახურულია, ამიტომ წაკითხვა აქაა.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }
  const { id } = await params;
  return NextResponse.json({ changes: await readOwnRevision("products", id, uid) });
}

/**
 * არსებული პროდუქტის შენახვა.
 *
 * პასუხი ვენდორს შენახვის წამსვე ეუბნება, რა მოხდა: `changesPending`,
 * როცა ცვლილება შემოწმებას ელოდება და საიტზე ძველი ვერსია ჩანს,
 * `backToModeration`, როცა უარყოფილი ნივთი ხელახლა რიგში დადგა.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  try {
    const result = await updateVendorProduct(uid, id, body);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof ListingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("updateVendorProduct failed", error);
    return NextResponse.json(
      { error: "პროდუქტის შენახვა ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
