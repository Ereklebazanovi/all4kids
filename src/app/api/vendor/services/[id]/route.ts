import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { readOwnRevision } from "@/lib/server/listing-revisions";
import { updateVendorService } from "@/lib/server/services";

/** შემოწმების მომლოდინე ცვლილება, ფორმის შესავსებად (იხ. პროდუქტის იგივე მარშრუტი) */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }
  const { id } = await params;
  return NextResponse.json({ changes: await readOwnRevision("services", id, uid) });
}

/**
 * არსებული სერვისის შენახვა. `changesPending` ვენდორს ეუბნება, რომ ცვლილება
 * შემოწმებას ელოდება და საიტზე ძველი ვერსია ჩანს.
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
    const result = await updateVendorService(uid, id, body);
    return NextResponse.json({ ok: true, ...result });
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
