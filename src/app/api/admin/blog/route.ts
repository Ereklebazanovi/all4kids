import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import {
  BlogError,
  createBlogPost,
  deleteBlogPost,
  setBlogPostPublished,
  updateBlogPost,
} from "@/lib/server/blog";
import type { BlogPostInput } from "@/lib/blog-input";

/* ==========================================================================
   ბლოგის ჩაწერის ერთადერთი გზა.

   `blogPosts` კლიენტისთვის ჩაწერაზე დახურულია (`firestore.rules`), ანუ ყველა
   ცვლილება აქ გადის. მიზეზი ერთია და ის `contentHtml`-ია: ეს ველი გვერდზე
   მარკირებად იქცევა და მისი გაფილტვრა ჩაწერის ერთადერთ გზაზე უნდა იდგეს.
   ბრაუზერში გაფილტვრა არაფერს იცავს, `firestore.rules` კი ტეგებს ვერ ამოწმებს.

   მეორე მიზეზი უფრო ჩვეულებრივია: `slug`, `publishedAt` და `readMinutes`
   სერვერზე ივსება, ანუ მოთხოვნის ტანს მათი კარნახი არ შეუძლია. `authorName`
   მათ შორის განზრახ არ არის: ის სტატიის ხელმოწერაა და არა ის, ვინც სისტემაშია
   შესული, ანუ ჩვეულებრივი, არჩევითი ველია ფორმაში.
   ========================================================================== */

/** ველების ჭერი. გრძელს `validateBlogPost` აჩერებს, აქ მხოლოდ ტიპი მოწმდება */
function readInput(body: unknown): BlogPostInput | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;

  if (typeof raw.title !== "string" || typeof raw.contentHtml !== "string") {
    return null;
  }

  return {
    title: raw.title,
    contentHtml: raw.contentHtml,
    excerpt: typeof raw.excerpt === "string" ? raw.excerpt : "",
    /* ხელმოწერა ფორმიდან მოდის და ეს სწორია: ის ტექსტის ავტორია და არა
       ის, ვინც სისტემაშია შესული. */
    ...(typeof raw.authorName === "string" ? { authorName: raw.authorName } : {}),
    published: raw.published === true,
    ...(typeof raw.coverImage === "string" && raw.coverImage
      ? { coverImage: raw.coverImage }
      : {}),
    ...(typeof raw.metaTitle === "string" ? { metaTitle: raw.metaTitle } : {}),
    ...(typeof raw.metaDescription === "string"
      ? { metaDescription: raw.metaDescription }
      : {}),
  };
}

/** ახალი სტატია */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const input = readInput(await request.json().catch(() => null));
  if (!input) {
    return NextResponse.json(
      { error: "სათაური ან ტექსტი მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    return NextResponse.json(await createBlogPost(input));
  } catch (error) {
    if (error instanceof BlogError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("createBlogPost failed", error);
    return NextResponse.json({ error: "სტატია ვერ შეინახა" }, { status: 500 });
  }
}

/**
 * არსებულის ცვლილება.
 *
 * ორ საქმეს აკეთებს და ეს განზრახაა: სრული რედაქტირება ფორმიდან, ან მხოლოდ
 * გამოქვეყნება-დამალვა სიიდან. მეორეზე მთელი ტექსტის უკან გაგზავნა აბსურდია,
 * ცალკე მარშრუტი კი ერთი ლოგიკური ველისთვის ზედმეტია.
 */
export async function PATCH(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json({ error: "სტატია მითითებული არ არის" }, { status: 400 });
  }

  try {
    /* მხოლოდ სტატუსის შეცვლა: ტანში `contentHtml` არ მოვიდა */
    if (body && !("contentHtml" in body) && typeof body.published === "boolean") {
      await setBlogPostPublished(id, body.published);
      return NextResponse.json({ ok: true });
    }

    const input = readInput(body);
    if (!input) {
      return NextResponse.json(
        { error: "სათაური ან ტექსტი მითითებული არ არის" },
        { status: 400 }
      );
    }

    return NextResponse.json(await updateBlogPost(id, input));
  } catch (error) {
    if (error instanceof BlogError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("updateBlogPost failed", error);
    return NextResponse.json({ error: "ცვლილება ვერ შეინახა" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  if (!id) {
    return NextResponse.json({ error: "სტატია მითითებული არ არის" }, { status: 400 });
  }

  try {
    await deleteBlogPost(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("deleteBlogPost failed", error);
    return NextResponse.json({ error: "სტატია ვერ წაიშალა" }, { status: 500 });
  }
}
