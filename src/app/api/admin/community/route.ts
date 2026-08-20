import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import {
  CommunityError,
  deleteCommunityPost,
  getCommunityPostsForAdmin,
  setCommunityHidden,
} from "@/lib/server/community";

/* ==========================================================================
   დაფის მოდერაცია.

   დაფა პოსტმოდერაციულია: განცხადება წინასწარი დამტკიცების გარეშე ჩნდება.
   ეს განზრახაა და არა დათმობა. ბარტერსა და გაჩუქებაზე დამტკიცების ლოდინი
   მოდულს კლავს: მშობელი ნივთს დღეს აჩუქებს და არა ხვალ, ხოლო ორდღიანი
   რიგი იმას ნიშნავს, რომ მეორედ ის აღარაფერს დადებს.

   სამაგიეროდ ადმინს ყოველ განცხადებაზე შეტყობინება მისდის, ანუ რიგი
   არსებობს, უბრალოდ ის ბლოკავს კი არა, ატყობინებს.
   ========================================================================== */

async function requireAdmin(request: Request): Promise<string | null> {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) return null;
  return uid;
}

/**
 * მოდერაციის სია.
 *
 * პანელის სხვა სიები პირდაპირ Firestore-იდან იკითხება, ეს კი აქედან:
 * `contactPhone` დოკუმენტში ზის და წესები წაკითხვას ველების დონეზე ვერ
 * ზღუდავენ, ანუ კოლექციაზე ღია წაკითხვა ნომრების ღია სიას ნიშნავდა.
 * პასუხში ნომერი არც ადმინს მიდის: მოდერაციისთვის ის საჭირო არაა.
 */
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  try {
    return NextResponse.json({ posts: await getCommunityPostsForAdmin() });
  } catch (error) {
    console.error("getCommunityPostsForAdmin failed", error);
    return NextResponse.json({ error: "სია ვერ ჩაიტვირთა" }, { status: 500 });
  }
}

/** დამალვა და დაბრუნება */
export async function PATCH(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    hidden?: boolean;
  } | null;

  if (!body?.id || typeof body.hidden !== "boolean") {
    return NextResponse.json({ error: "მოთხოვნა არასრულია" }, { status: 400 });
  }

  try {
    await setCommunityHidden(body.id, body.hidden);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CommunityError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("setCommunityHidden failed", error);
    return NextResponse.json({ error: "ცვლილება ვერ შეინახა" }, { status: 500 });
  }
}

/** წაშლა. მხოლოდ სპამისთვის: ჩვეულებრივი შემთხვევა დამალვაა */
export async function DELETE(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  if (!id) {
    return NextResponse.json(
      { error: "განცხადება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    await deleteCommunityPost(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CommunityError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("deleteCommunityPost failed", error);
    return NextResponse.json({ error: "განცხადება ვერ წაიშალა" }, { status: 500 });
  }
}
