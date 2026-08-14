import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { updateVendorProduct } from "@/lib/server/products";

/**
 * არსებული პროდუქტის შენახვა.
 *
 * პასუხში `backToModeration` ვენდორს ეუბნება, რომ ცვლილებამ ნივთი
 * კატალოგიდან დროებით მოხსნა. ეს ერთადერთი გზაა, რომ მან ეს შენახვის
 * წამსვე გაიგოს და არა მაშინ, როცა პროდუქტს საიტზე ვეღარ იპოვის.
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
    const backToModeration = await updateVendorProduct(uid, id, body);
    return NextResponse.json({ ok: true, backToModeration });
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
