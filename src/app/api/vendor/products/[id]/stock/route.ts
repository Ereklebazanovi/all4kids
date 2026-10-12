import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { changeVendorStock } from "@/lib/server/products";

/**
 * მარაგის სწრაფი შეცვლა სიიდან: `{ delta: 1 }`, `{ delta: -1 }` ან `{ set: 0 }`.
 *
 * პასუხში ბაზის ახალი მარაგია და ეკრანი სწორედ მას აჩვენებს, რადგან
 * ეკრანზე ნაჩვენები რიცხვი ამასობაში გაყიდვამ შეიძლება შეცვალა.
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
    const stock = await changeVendorStock(uid, id, body);
    return NextResponse.json({ ok: true, stock });
  } catch (error) {
    if (error instanceof ListingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("changeVendorStock failed", error);
    return NextResponse.json(
      { error: "მარაგი ვერ შეიცვალა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
