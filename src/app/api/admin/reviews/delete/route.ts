import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { ReviewError, deleteReview } from "@/lib/server/reviews";

/**
 * შეფასების წაშლა.
 *
 * სერვერზეა, რადგან წაშლას საშუალოც უნდა მოჰყვეს. კლიენტიდან პირდაპირი
 * წაშლა დოკუმენტს წაშლიდა და `ratingCount`-ს ძველს დატოვებდა, ანუ ნივთს
 * ექნებოდა ხუთი ხმა და ოთხი შეფასება.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { reviewId } = (await request.json().catch(() => ({}))) as {
    reviewId?: string;
  };

  if (!reviewId) {
    return NextResponse.json(
      { error: "შეფასება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    await deleteReview(reviewId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ReviewError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("deleteReview failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
