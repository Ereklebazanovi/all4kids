import { NextResponse } from "next/server";
import { getUidFromRequest, hasAccount } from "@/lib/server/auth";
import {
  CommunityError,
  createCommunityPost,
  deleteCommunityPost,
  renewCommunityPost,
  setCommunityStatus,
  updateCommunityPost,
} from "@/lib/server/community";
import { getMyCommunityPosts } from "@/lib/server/community";
import { KINDS, MAX_IMAGES, type CommunityPostInput } from "@/lib/community-input";
import { isAgeGroup } from "@/lib/taxonomy";
import type { AgeGroup, CommunityKind } from "@/types";

/* ==========================================================================
   დაფაზე ჩაწერის ერთადერთი გზა.

   `communityPosts` კლიენტისთვის ჩაწერაზე დახურულია (`firestore.rules`).
   სამი მიზეზი, სამივე პროექტის უკვე დაწერილი წესია:

   1. ყოველი ახალი განცხადება ადმინთან შეტყობინებას აგზავნის, სხვისთვის
      ჩაწერა კი ბრაუზერს არ შეუძლია და არც უნდა შეეძლოს.
   2. `searchTokens`, `expiresAt`, `status` და `authorName` სერვერზე ითვლება,
      ანუ მოთხოვნის ტანს მათი კარნახი არ შეუძლია.
   3. აქტიური განცხადებების ლიმიტი კლიენტში არ არსებობს.

   ადრე ამ კოლექციაზე წესი ღია იყო (`allow create: if isSignedIn()`) და ორივე
   ნახვრეტი სწორედ იქიდან მოდიოდა: ლიმიტის გარეშე ერთი ციკლი კონსოლიდან
   დაფას ათას განცხადებაში ხრჩობდა, ხოლო ავტორის შეუზღუდავი `update` ადმინის
   მიერ დამალულ განცხადებას უკან აბრუნებდა.
   ========================================================================== */

function readAges(value: unknown): AgeGroup[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is AgeGroup => typeof item === "string" && isAgeGroup(item)
  );
}

function readInput(body: unknown): CommunityPostInput | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;

  if (!KINDS.some((item) => item.value === raw.kind)) return null;
  const kind = raw.kind as CommunityKind;
  if (typeof raw.title !== "string" || typeof raw.description !== "string") {
    return null;
  }

  return {
    kind,
    title: raw.title,
    description: raw.description,
    images: Array.isArray(raw.images)
      ? raw.images
          .filter((item): item is string => typeof item === "string")
          .slice(0, MAX_IMAGES)
      : [],
    city: typeof raw.city === "string" ? raw.city : "",
    ageGroups: readAges(raw.ageGroups),
    parentCategoryId:
      typeof raw.parentCategoryId === "string" && raw.parentCategoryId
        ? raw.parentCategoryId
        : null,
    contactPhone: typeof raw.contactPhone === "string" ? raw.contactPhone : "",
  };
}

function unauthorized() {
  return NextResponse.json(
    { error: "განცხადების დასადებად შედით სისტემაში" },
    { status: 401 }
  );
}

/** შეცდომის ერთი გამტარი: `CommunityError` ეკრანზე გამოსატან ტექსტს ატარებს */
function handle(error: unknown, fallback: string) {
  if (error instanceof CommunityError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  console.error(fallback, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/**
 * ავტორის საკუთარი განცხადებები.
 *
 * რატომ სერვერიდან და არა პირდაპირ Firestore-იდან, როგორც პანელის სხვა
 * სიები: `contactPhone` ამ დოკუმენტში ზის, ხოლო `firestore.rules` წაკითხვას
 * ველების დონეზე ვერ ზღუდავს. ღია წაკითხვა იმას ნიშნავდა, რომ ნომრის მთელი
 * დაცვა ერთი მოთხოვნით შემოვლებადია: ბოტს გვერდის გახსნაც კი არ დასჭირდება.
 * ამიტომ ამ კოლექციაზე კლიენტის წაკითხვა საერთოდ დახურულია და ნომერი
 * პასუხებში არასდროს მოდის.
 */
export async function GET(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) return unauthorized();

  try {
    return NextResponse.json({ posts: await getMyCommunityPosts(uid) });
  } catch (error) {
    return handle(error, "სია ვერ ჩაიტვირთა");
  }
}

export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) return unauthorized();

  /* ნამდვილი ანგარიში და არა სტუმარი.

     `/community/new` ამას უკვე ამოწმებდა, მაგრამ მხოლოდ ინტერფეისში, ხოლო
     ინტერფეისის შემოწმება ამ პროექტში განზრახ არ ითვლება ბარიერად. ორი რამ
     ეკიდებოდა ამას.

     ავტორის სახელი: სტუმარს `users/{uid}` არ აქვს, ანუ `authorNameFor`
     „მშობელს" წერდა და დაფაზე ჩნდებოდა უსახელო განცხადება, რომელსაც უკან
     ცოცხალი ადამიანი არ ედგა.

     და, რაც უფრო მნიშვნელოვანია, სამი აქტიური განცხადების ლიმიტი uid-ზე
     ითვლება. ანონიმური სესია უფასოა და შეუზღუდავი, ანუ ეს ლიმიტი ახალი
     სტუმრის სესიით იშლებოდა ისე, როგორც არ არსებობდა. სწორედ ეს ლიმიტია
     ერთადერთი, რაც დაფის მოცულობას ზღუდავს.

     ცვლილება და წაშლა განზრახ არ იკეტება: იქ მფლობელობა ისედაც მოწმდება,
     ხოლო აქ დახურვა ძველ ჩანაწერს პატრონს მოაშორებდა. */
  if (!(await hasAccount(uid))) {
    return NextResponse.json(
      { error: "განცხადების დასადებად შექმენით ანგარიში" },
      { status: 403 }
    );
  }

  const input = readInput(await request.json().catch(() => null));
  if (!input) {
    return NextResponse.json(
      { error: "შეავსეთ სათაური და აღწერა" },
      { status: 400 }
    );
  }

  try {
    return NextResponse.json({ id: await createCommunityPost(uid, input) });
  } catch (error) {
    return handle(error, "განცხადება ვერ დაიდო");
  }
}

/**
 * ცვლილება.
 *
 * სამ საქმეს აკეთებს და ეს განზრახაა: სრული რედაქტირება ფორმიდან, სტატუსის
 * შეცვლა („გატანილია" და უკან) და ვადის გახანგრძლივება. ბოლო ორზე მთელი
 * ტექსტის უკან გაგზავნა აბსურდია, სამი ცალკე მარშრუტი კი ერთ დოკუმენტზე
 * ზედმეტი.
 */
export async function PATCH(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) return unauthorized();

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json(
      { error: "განცხადება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    if (body?.action === "renew") {
      await renewCommunityPost(uid, id);
      return NextResponse.json({ ok: true });
    }

    if (body?.status === "taken" || body?.status === "active") {
      await setCommunityStatus(uid, id, body.status);
      return NextResponse.json({ ok: true });
    }

    const input = readInput(body);
    if (!input) {
      return NextResponse.json(
        { error: "შეავსეთ სათაური და აღწერა" },
        { status: 400 }
      );
    }

    await updateCommunityPost(uid, id, input);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handle(error, "ცვლილება ვერ შეინახა");
  }
}

export async function DELETE(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) return unauthorized();

  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  if (!id) {
    return NextResponse.json(
      { error: "განცხადება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    await deleteCommunityPost(id, uid);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handle(error, "განცხადება ვერ წაიშალა");
  }
}
