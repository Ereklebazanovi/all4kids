import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { ReviewError, createReview } from "@/lib/server/reviews";

/**
 * შეფასების დატოვება.
 *
 * სერვერზეა არა შეტყობინების გამო, არამედ იმიტომ, რომ უფლება უნდა
 * შემოწმდეს: შეფასება ჩაბარებულ შეკვეთას ან დასრულებულ ჯავშანს მოსდევს.
 * კლიენტს ეს შემოწმება რომ დარჩენოდა, მისი გვერდის ავლა ერთ fetch-ს
 * მოითხოვდა.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    targetType?: string;
    targetId?: string;
    sourceId?: string;
    rating?: number;
    comment?: string;
  };

  const targetType = body.targetType;
  const targetId = body.targetId?.trim();
  const sourceId = body.sourceId?.trim();

  if (
    (targetType !== "product" && targetType !== "service") ||
    !targetId ||
    !sourceId
  ) {
    return NextResponse.json(
      { error: "მითითებული არ არის, რას აფასებთ" },
      { status: 400 }
    );
  }

  try {
    const id = await createReview(uid, {
      targetType,
      targetId,
      sourceId,
      rating: Number(body.rating),
      comment: body.comment,
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    if (error instanceof ReviewError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("createReview failed", error);
    return NextResponse.json(
      { error: "შეფასების გაგზავნა ვერ მოხერხდა" },
      { status: 500 }
    );
  }
}
