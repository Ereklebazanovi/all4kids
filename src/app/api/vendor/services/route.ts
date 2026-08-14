import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ListingError } from "@/lib/server/listings";
import { createVendorService } from "@/lib/server/services";

/**
 * ახალი სერვისის შენახვა. პროდუქტის ანალოგი, იმავე მიზეზით სერვერზე:
 * ადმინს რიგში დადგომა უნდა შეეტყოს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));

  try {
    const id = await createVendorService(uid, body);
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    if (error instanceof ListingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("createVendorService failed", error);
    return NextResponse.json(
      { error: "სერვისის შენახვა ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
