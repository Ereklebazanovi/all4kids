import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import {
  createVendorApplication,
  VendorApplicationError,
  type VendorApplicationInput,
} from "@/lib/server/vendors";
import { adminUids, notify } from "@/lib/server/notify";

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

    /* ადმინს განაცხადი პანელის გახსნამდე უნდა დაუდგეს რიგში. დამტკიცების
       ლოდინი ვენდორისთვის პირველი შთაბეჭდილებაა და ის დღეებით არ უნდა
       გაიწელოს მხოლოდ იმიტომ, რომ არავინ შეამოწმა. */
    await notify(
      (await adminUids()).map((adminUid) => ({
        uid: adminUid,
        type: "vendor.applied" as const,
        title: "ახალი ვენდორის განაცხადი",
        body: `${body.businessName?.trim() || "სახელის გარეშე"} ელოდება დამტკიცებას.`,
        href: "/admin/vendors",
      }))
    );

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
