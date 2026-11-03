import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { signUpload, UploadSignError } from "@/lib/server/uploads";

/**
 * ფოტოს ატვირთვის ხელმოწერა, ერთი ფაილისთვის (`signUpload`).
 *
 * ანგარიშის მქონე ტოკენით მოდის, მყიდველი კი მიმოწერაში შეკვეთის ბმულის
 * კოდით, რადგან სტუმარს სხვა გასაღები არ აქვს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  const body = (await request.json().catch(() => ({}))) as { purpose?: string; code?: string };
  const purpose = body.purpose === "thread" ? "thread" : "general";

  try {
    return NextResponse.json(
      await signUpload({ uid, purpose, code: typeof body.code === "string" ? body.code : null })
    );
  } catch (error) {
    if (error instanceof UploadSignError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("signUpload failed", error);
    return NextResponse.json(
      { error: "ფოტოს ატვირთვა ახლა ვერ ხერხდება. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
