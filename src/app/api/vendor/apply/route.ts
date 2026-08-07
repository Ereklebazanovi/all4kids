import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import {
  createVendorApplication,
  VendorApplicationError,
  type VendorApplicationInput,
} from "@/lib/server/vendors";

/**
 * ვენდორის განაცხადი.
 *
 * ადრე ვენდორის დოკუმენტს კლიენტი ქმნიდა პირდაპირ Firestore-ში. ახლა ის
 * აქ იქმნება, რადგან თანხმობის ჩანაწერი ხელშეკრულების ერთადერთი
 * მტკიცებულებაა და მას ბრაუზერი ვერ დაწერს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ჯერ გაიარეთ ავტორიზაცია" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as VendorApplicationInput;

  try {
    await createVendorApplication(uid, body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof VendorApplicationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("createVendorApplication failed", error);
    return NextResponse.json(
      { error: "განაცხადის გაგზავნა ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
