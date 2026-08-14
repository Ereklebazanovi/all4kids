import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { updateVendorService } from "@/lib/server/services";

/**
 * არსებული სერვისის შენახვა. `backToModeration` ვენდორს ეუბნება, რომ
 * ცვლილებამ სერვისი დროებით მოხსნა საიტიდან.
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
    const backToModeration = await updateVendorService(uid, id, body);
    return NextResponse.json({ ok: true, backToModeration });
  } catch (error) {
    if (error instanceof ListingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("updateVendorService failed", error);
    return NextResponse.json(
      { error: "სერვისის შენახვა ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
