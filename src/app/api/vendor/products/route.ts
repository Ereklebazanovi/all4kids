import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { createVendorProduct } from "@/lib/server/products";

/**
 * ახალი პროდუქტის შენახვა.
 *
 * ადრე ამ ჩანაწერს ბრაუზერი წერდა პირდაპირ Firestore-ში, ანუ სერვერზე
 * მომენტი, სადაც ადმინისთვის შეტყობინება დაიწერებოდა, არ არსებობდა.
 * `vendorId` აღარ მოდის სხეულში: ის ტოკენიდან იკითხება, რომ ვენდორმა
 * სხვის მაღაზიაში ვერაფერი დადოს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));

  try {
    const id = await createVendorProduct(uid, body);
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    if (error instanceof ListingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("createVendorProduct failed", error);
    return NextResponse.json(
      { error: "პროდუქტის შენახვა ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
