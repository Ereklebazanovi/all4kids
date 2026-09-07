import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { COMMUNITY_TAG, LIST_SECONDS, cached, refreshCommunity } from "@/lib/server/cache";
import { adminUids, notify } from "@/lib/server/notify";
import {
  buildSearchTokens,
  queryTerms,
  searchCandidates,
  termMatches,
} from "@/lib/search-tokens.mjs";
import {
  COMMUNITY_DAYS,
  DAILY_CONTACT_VIEWS,
  DAY_MS,
  MAX_ACTIVE_POSTS,
  MAX_IMAGES,
  REMIND_BEFORE_DAYS,
  isLooking,
  kindBadge,
  validateCommunityPost,
  type CommunityPostInput,
} from "@/lib/community-input";
import { phoneDigits } from "@/lib/phone";
import { dayKey } from "@/lib/format";
import { isAgeGroup } from "@/lib/taxonomy";
import type {
  AgeGroup,
  CommunityKind,
  CommunityPost,
  CommunityStatus,
  User,
} from "@/types";

/* ==========================================================================
   Community დაფა: ბარტერი და გაჩუქება (დანართი 2.2).

   რატომ სერვერზე. იგივე წესი, რაც პროდუქტსა და სერვისს: ჩაწერა, რომელიც
   სხვამ უნდა გაიგოს, ბრაუზერში არ ხდება. ყოველი ახალი განცხადება ადმინთან
   შეტყობინებას აგზავნის, ხოლო დაფაზე წინასწარი დამტკიცება არ არის, ანუ
   სწორედ ეს შეტყობინებაა ერთადერთი, რაც უცხო ტექსტს ეკრანზე უპატრონოდ
   დარჩენისგან იცავს.

   რა ივსება მხოლოდ აქ და ფორმის შემონატანიდან არასდროს: `authorUid`,
   `authorName`, `status`, `isHidden`, `searchTokens`, `bumpedAt`,
   `expiresAt`, `categoryName`. მოთხოვნის ტანს მათი კარნახი არ შეუძლია.

   ვადა ამ მოდულის ცენტრია და არა დამატება. მკვდარი განცხადება ის ერთი რამაა,
   რაც ასეთ დაფებს კლავს: ნივთი უკვე წაიღეს, განცხადება კი დგას და მეხუთე
   მშობელი პასუხს ვერ იღებს. ამიტომ განცხადება თავად ვადაგასულდება, ავტორს
   კი სამი დღით ადრე შეხსენება მისდის.
   ========================================================================== */

export class CommunityError extends Error {}

function fail(message: string): never {
  throw new CommunityError(message);
}

/**
 * რას ხედავს გვერდი.
 *
 * ნომერი აქ განზრახ არ არის. ის სერვერზე დახატულ HTML-ში არ უნდა მოხვდეს:
 * სტუმარს ის არ ეჩვენება, ხოლო „არ ეჩვენება" და „გვერდის კოდში წერია" ერთი
 * და იგივე იქნებოდა, თუ ტექსტი პასუხში მაინც წავიდა. ნომერი ცალკე,
 * ავტორიზებულ მოთხოვნაზე გაიცემა (`getContactPhone`).
 */
export type CommunityPublic = Omit<CommunityPost, "contactPhone">;

function toPublic(
  doc: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot
): CommunityPublic {
  const data = { ...(doc.data() as Omit<CommunityPost, "id">) };
  delete (data as Partial<CommunityPost>).contactPhone;
  return { ...data, id: doc.id };
}

/**
 * საძიებო თეგები განცხადებიდან.
 *
 * სათაური და „სანაცვლოდ" ერთად მიდის `name`-ად და არა `tags`-ად: `name`-ის
 * სიტყვები პრეფიქსებადაც იშლება, ანუ „ეტლ"-ზე აკრეფილიც პოულობს. ბარტერზე
 * მშობელი ხშირად სწორედ იმას ეძებს, რაც ავტორს **სჭირდება**, და ეს ისეთივე
 * საძიებო ტექსტია, როგორც სათაური.
 *
 * აღწერა არც აქ არის, იმავე მიზეზით რაც პროდუქტზე: ის გრძელია, თეგებს ბერავს
 * და თითქმის ყველა სიტყვა ყველა განცხადებაში გვხვდება.
 */
function tokensFor(input: {
  title: string;
  wants?: string;
  categoryName: string;
}): string[] {
  return buildSearchTokens({
    name: `${input.title} ${input.wants ?? ""}`.trim(),
    categoryName: input.categoryName,
  });
}

/** მთავარი კატეგორიის სახელი. არასწორი id ნიშნავს „კატეგორიის გარეშე" */
async function categoryNameFor(id: string | null): Promise<{
  parentCategoryId: string | null;
  categoryName: string;
}> {
  if (!id) return { parentCategoryId: null, categoryName: "" };

  const snap = await adminDb.collection(COLLECTIONS.categories).doc(id).get();
  if (!snap.exists) return { parentCategoryId: null, categoryName: "" };

  const data = snap.data() as { name?: string; parentId?: string | null };
  /* მხოლოდ მთავარი კატეგორია. დერეფანში მდგარი ნივთისთვის ქვე-კატეგორია
     ზედმეტად წვრილია: ავტორი „საბავშვო ეტლს" ირჩევს და არა „სამ თვლიან
     სასეირნო ეტლს", ხოლო არასწორად არჩეული წვრილი კატეგორია ფილტრში
     უარესია, ვიდრე მისი არარსებობა. */
  if (data.parentId) return { parentCategoryId: null, categoryName: "" };

  return { parentCategoryId: snap.id, categoryName: data.name ?? "" };
}

/** საერთო ნაწილი დადებასა და რედაქტირებაზე */
async function prepare(input: CommunityPostInput) {
  const problem = validateCommunityPost(input);
  if (problem) fail(problem);

  const { parentCategoryId, categoryName } = await categoryNameFor(
    input.parentCategoryId
  );

  const title = input.title.trim();
  /* ბარტერის ველი სხვა ტიპებზე იგნორირდება: ტიპის შეცვლისას ძველი
     „სანაცვლოდ" ბაზაში დარჩენილი ტექსტი განცხადებას ეწინააღმდეგებოდა. */
  const wants = input.kind === "barter" ? (input.wants ?? "").trim() : "";

  return {
    wants,
    fields: {
      kind: input.kind,
      title,
      description: input.description.trim(),
      /* „ვეძებ"-ს ფოტო არ აქვს: ნივთი ჯერ არ არსებობს. ეს სერვერზე იჭრება
         და არა მხოლოდ ფორმაზე იმალება, თორემ ტიპის შეცვლის შემდეგ ძველი
         ფოტოები ბაზაში დარჩებოდა და ბარათი მათ ისევ დახატავდა. */
      images: isLooking(input.kind) ? [] : input.images.slice(0, MAX_IMAGES),
      city: input.city.trim(),
      ageGroups: input.ageGroups.filter(isAgeGroup),
      parentCategoryId,
      categoryName,
      contactPhone: phoneDigits(input.contactPhone),
      searchTokens: tokensFor({ title, wants, categoryName }),
    },
  };
}

/**
 * ავტორის სახელი.
 *
 * დოკუმენტში იწერება და არა ხატვისას იკითხება: ოცი განცხადების სია სხვა
 * შემთხვევაში ოც დამატებით წაკითხვას ნიშნავდა. ცარიელი სახელი „მშობელია":
 * დაფაზე ანონიმური ჩანაწერი უცნაურად გამოიყურება, ხოლო ელფოსტის ჩვენება
 * გამორიცხულია.
 */
async function authorNameFor(uid: string): Promise<string> {
  const snap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  const name = snap.exists ? (snap.data() as User).displayName : "";
  return (name || "").trim() || "მშობელი";
}

/** რამდენი აქტიური განცხადება აქვს. `count()` და არა სია: ერთი წაკითხვა */
async function activeCount(uid: string): Promise<number> {
  const snap = await adminDb
    .collection(COLLECTIONS.communityPosts)
    .where("authorUid", "==", uid)
    .where("status", "==", "active")
    .count()
    .get();
  return snap.data().count;
}

/**
 * ახალი განცხადება.
 *
 * ლიმიტი ტრანზაქციაში არ არის და ეს შეგნებული დათმობაა: ორი ერთდროული
 * გაგზავნა თეორიულად მეოთხე განცხადებას გაატარებს. ტრანზაქცია აქ იმას
 * ნიშნავდა, რომ მთელი კოლექცია ჩაიკეტოს იმისთვის, რასაც შედეგად ერთი
 * ზედმეტი განცხადება მოჰყვება, ხოლო ადმინი მას ისედაც ხედავს.
 */
export async function createCommunityPost(
  uid: string,
  input: CommunityPostInput
): Promise<string> {
  const { fields, wants } = await prepare(input);

  if ((await activeCount(uid)) >= MAX_ACTIVE_POSTS) {
    fail(
      `ერთდროულად ${MAX_ACTIVE_POSTS} აქტიური განცხადება შეიძლება. დახურეთ ერთი, რომ ახალი დადოთ.`
    );
  }

  const authorName = await authorNameFor(uid);
  const now = Date.now();

  const ref = await adminDb.collection(COLLECTIONS.communityPosts).add({
    ...fields,
    ...(wants ? { wants } : {}),
    authorUid: uid,
    authorName,
    status: "active" satisfies CommunityStatus,
    isHidden: false,
    createdAt: now,
    updatedAt: now,
    bumpedAt: now,
    expiresAt: now + COMMUNITY_DAYS * DAY_MS,
  });

  refreshCommunity();

  /* ადმინს ყოველი განცხადება მისდის, რადგან დაფა პოსტმოდერაციულია: ნივთი
     ეკრანზე დამტკიცების გარეშე ჩნდება. თუ ეს ოდესმე ხმაური გახდება,
     გამოსავალი არხების ფილტრია `notify()`-ში და არა აქ ჩუმად გამოტოვება. */
  const admins = await adminUids();
  await notify(
    admins.map((adminUid) => ({
      uid: adminUid,
      type: "community.posted" as const,
      title: "ახალი განცხადება დაფაზე",
      body: `${authorName} ${kindBadge(fields.kind)}: „${fields.title}" (${fields.city})`,
      href: "/admin/community",
    }))
  );

  return ref.id;
}

/** ავტორის დოკუმენტი, უფლების შემოწმებით */
async function ownedRef(uid: string, id: string) {
  const ref = adminDb.collection(COLLECTIONS.communityPosts).doc(id);
  const snap = await ref.get();
  if (!snap.exists) fail("განცხადება ვერ მოიძებნა.");

  const post = snap.data() as CommunityPost;
  if (post.authorUid !== uid) fail("ეს განცხადება თქვენი არ არის.");

  return { ref, post };
}

/** არსებულის ცვლილება. ვადა არ იწევს: რედაქტირება განახლება არ არის */
export async function updateCommunityPost(
  uid: string,
  id: string,
  input: CommunityPostInput
): Promise<void> {
  const { ref, post } = await ownedRef(uid, id);
  if (post.isHidden) {
    fail("განცხადება ადმინისტრატორმა დამალა. მიმართეთ მხარდაჭერას.");
  }

  const { fields, wants } = await prepare(input);

  await ref.update({
    ...fields,
    /* გაჩუქებად შეცვლილ განცხადებას „სანაცვლოდ" უნდა **წაეშალოს** და არა
       გამოტოვდეს: გამოტოვება ბაზაში ძველ ტექსტს დატოვებდა და გვერდი ისევ
       „სანაცვლოდ: ეტლი"-ს აჩვენებდა იმაზე, რაც უკვე საჩუქარია. */
    wants: wants ? wants : FieldValue.delete(),
    updatedAt: Date.now(),
  });

  refreshCommunity();
}

/**
 * „გატანილია" და უკან.
 *
 * ვადაგასულის ხელახლა გახსნა განზრახ იგივე გზას გადის: ავტორი მას სიაში
 * ხედავს და ერთი ღილაკით აბრუნებს, ახლის დაწერის გარეშე. ვადა ამ დროს
 * თავიდან ითვლება, თორემ დაბრუნებული განცხადება მაშინვე ისევ გავიდოდა.
 */
export async function setCommunityStatus(
  uid: string,
  id: string,
  status: CommunityStatus
): Promise<void> {
  if (status !== "active" && status !== "taken") {
    fail("სტატუსი არასწორია.");
  }

  const { ref, post } = await ownedRef(uid, id);
  if (post.isHidden) fail("დამალული განცხადება არ იხსნება.");

  const now = Date.now();

  if (status === "active") {
    if ((await activeCount(uid)) >= MAX_ACTIVE_POSTS && post.status !== "active") {
      fail(
        `ერთდროულად ${MAX_ACTIVE_POSTS} აქტიური განცხადება შეიძლება. დახურეთ ერთი, რომ ეს დააბრუნოთ.`
      );
    }

    await ref.update({
      status: "active" satisfies CommunityStatus,
      bumpedAt: now,
      expiresAt: now + COMMUNITY_DAYS * DAY_MS,
      closedAt: FieldValue.delete(),
      remindedAt: FieldValue.delete(),
      updatedAt: now,
    });
  } else {
    await ref.update({
      status: "taken" satisfies CommunityStatus,
      closedAt: now,
      updatedAt: now,
    });
  }

  refreshCommunity();
}

/**
 * ვადის გახანგრძლივება, შინაარსის შეცვლის გარეშე.
 *
 * `setCommunityStatus(active)`-ისგან იმით განსხვავდება, რომ აქტიურ
 * განცხადებაზეც მუშაობს და ლიმიტს არ ეკითხება: ეს იგივე განცხადებაა,
 * რომელიც უკვე ითვლება.
 */
export async function renewCommunityPost(uid: string, id: string): Promise<void> {
  const { ref, post } = await ownedRef(uid, id);
  if (post.isHidden) fail("დამალული განცხადება არ ახლდება.");

  const now = Date.now();
  await ref.update({
    status: "active" satisfies CommunityStatus,
    bumpedAt: now,
    expiresAt: now + COMMUNITY_DAYS * DAY_MS,
    closedAt: FieldValue.delete(),
    /* შეხსენების ნიშანი იშლება, თორემ მეორე ოცდაათდღიანი ციკლი უშეხსენებოდ
       გავიდოდა: განრიგი მას მხოლოდ ერთხელ აგზავნის. */
    remindedAt: FieldValue.delete(),
    updatedAt: now,
  });

  refreshCommunity();
}

/** წაშლა. ავტორი თავისას, ადმინი ნებისმიერს */
export async function deleteCommunityPost(
  id: string,
  uid?: string
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.communityPosts).doc(id);

  if (uid) {
    await ownedRef(uid, id);
  } else {
    const snap = await ref.get();
    if (!snap.exists) fail("განცხადება ვერ მოიძებნა.");
  }

  await ref.delete();
  refreshCommunity();
}

/**
 * დამალვა ადმინის მიერ.
 *
 * წაშლა ცალკე მოქმედებაა და ეს განზრახაა: დამალული განცხადება ავტორს თავის
 * სიაში მიზეზთან ერთად ჩანს, წაშლილი კი უკვალოდ ქრება და ავტორი ფიქრობს,
 * რომ სისტემა გატყდა. წაშლა მხოლოდ სპამისთვისაა.
 */
export async function setCommunityHidden(
  id: string,
  hidden: boolean
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.communityPosts).doc(id);
  const snap = await ref.get();
  if (!snap.exists) fail("განცხადება ვერ მოიძებნა.");

  await ref.update({ isHidden: hidden, updatedAt: Date.now() });
  refreshCommunity();
}

/**
 * საკონტაქტო ნომერი, მხოლოდ ავტორიზებულს და დღიური ჭერით.
 *
 * ცალკე გზა და არა გვერდის ნაწილი: სერვერზე დახატულ HTML-ში ნომერი არ უნდა
 * მოხვდეს, თორემ „მხოლოდ ავტორიზებულს ეჩვენება" კოდის დათვალიერებით
 * გვერდის ავლით შემოვლებადია და მთელი ზომა უაზრდება.
 *
 * ავტორიზაცია მარტო საკმარისი არ აღმოჩნდა. ის ანონიმურ ბოტს აჩერებს,
 * რეგისტრირებულს კი არა: განცხადებების id-ები საჯარო სიაშია, ანუ ერთი
 * ნამდვილი ანგარიშით სკრიპტი მთელ დაფას გადაივლიდა. ამიტომ დღეში
 * `DAILY_CONTACT_VIEWS` ნომერია და მრიცხველი აქვე, ჩაწერის იმავე გზაზე
 * ზის: შემოწმება, რომელიც მარშრუტში იწერება, მეორე მარშრუტის გაჩენისთანავე
 * იკარგება.
 *
 * ქეშირებული არ არის: ეს კონკრეტული მოქმედებაა და არა გვერდის ხატვა.
 */
export class ContactLimitError extends Error {}

export async function getContactPhone(
  uid: string,
  id: string
): Promise<string | null> {
  const snap = await adminDb
    .collection(COLLECTIONS.communityPosts)
    .doc(id)
    .get();
  if (!snap.exists) return null;

  const post = snap.data() as CommunityPost;
  /* დამალულ ან ვადაგასულ განცხადებაზე ნომერი აღარ გაიცემა: გვერდიც აღარ
     ჩანს და ბმულის შენახვა ამ წესს არ უნდა უვლიდეს გვერდს. */
  if (post.isHidden || post.status === "expired") return null;

  const phone = post.contactPhone || null;
  if (!phone) return null;

  /* საკუთარ განცხადებას ლიმიტი არ ეხება: ავტორი თავის ნომერს ისედაც
     იცნობს და მისი დათვლა მხოლოდ ჭერს შეჭამდა. */
  if (post.authorUid === uid) return phone;

  await chargeContactView(uid, id);
  return phone;
}

/**
 * დღიური მრიცხველი.
 *
 * ტრანზაქციაში, რადგან პარალელური მოთხოვნები სწორედ ის შემთხვევაა,
 * რომლისთვისაც ეს ლიმიტი არსებობს: სკრიპტი მოთხოვნებს ერთდროულად აგზავნის,
 * ტრანზაქციის გარეშე კი ყველა მათგანი ერთსა და იმავე ძველ რიცხვს წაიკითხავს
 * და ჭერს გვერდს აუვლის.
 *
 * ნანახი id-ები ინახება და არა უბრალო რიცხვი: ერთი და იმავე განცხადების
 * მეორედ გახსნა უფასოა. მასივი ჭერით შემოსაზღვრულია, ანუ დოკუმენტი ვერ
 * გაიზრდება.
 *
 * ცალკე კოლექციაა და არა ველი `users/{uid}`-ზე, იმავე მიზეზით, რის გამოც
 * push-ის გამოწერები ცალკე ზის: მომხმარებლის დოკუმენტს `AuthContext`
 * ბრაუზერში სტრიმავს და მისი მფლობელი მასზე ჩაწერასაც ახერხებს, ანუ
 * მრიცხველი ერთდროულად გაჟონავდა და წაშლადი იქნებოდა.
 */
async function chargeContactView(uid: string, postId: string): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.contactViews).doc(uid);
  const today = dayKey();

  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists
      ? (snap.data() as { day?: string; ids?: string[] })
      : {};

    /* სხვა დღე ნიშნავს ახალ ფურცელს. ძველი id-ები არ გვჭირდება: ეს
       მრიცხველია და არა ისტორია. */
    const ids = data.day === today ? (data.ids ?? []) : [];

    if (ids.includes(postId)) return;

    if (ids.length >= DAILY_CONTACT_VIEWS) {
      throw new ContactLimitError(
        `დღეში ${DAILY_CONTACT_VIEWS} ნომრის ნახვა შეიძლება. ლიმიტი შუაღამისას განახლდება.`
      );
    }

    tx.set(ref, { day: today, ids: [...ids, postId], updatedAt: Date.now() });
  });
}

/* ==========================================================================
   წაკითხვა.

   იგივე ხარჯის დისციპლინა, რაც კატალოგსა და ბლოგში: ფილტრი მოთხოვნაშია,
   გვერდი `limit`-ით მოდის, რიცხვი `count()`-ით ითვლება და ყველაფერი ქეშს
   გადის, რადგან დაფა ყველა ვიზიტორისთვის ერთი და იგივეა.

   რა რჩება მოთხოვნაში და რა კოდში. Firestore-ს ფილტრების ყოველი კომბინაცია
   ცალკე ინდექსი სჭირდება, ამიტომ მოთხოვნაში მხოლოდ ისაა, რაც ყველაზე მეტს
   ჭრის: ქალაქი და ასაკი (ან ძებნის თეგები). ტიპი და კატეგორია კოდში
   მუშავდება შემოსაზღვრულ ფანჯარაში, ზუსტად ისე, როგორც სერვისების
   კატალოგში: ორივე უხეში ფილტრია და დაფის ნახევარს ისედაც ტოვებს.
   ========================================================================== */

export interface CommunityFilters {
  /* „ყველა" სამივეს აჩვენებს და არა მხოლოდ მთავაზებლებს. დაფაზე ჯერ
     ორნიშნა რიცხვი განცხადებაა, ანუ გაფილტვრა პრობლემა არ არის, ხმაურის
     შიშით კი სწორედ ის ეფექტი დაიკარგებოდა, რისთვისაც „ვეძებ" შემოვიდა:
     მთავაზებელი მას უნდა ხედავდეს უთხოვნელად. */
  kind?: CommunityKind;
  city?: string;
  ageGroups?: AgeGroup[];
  parentCategoryId?: string;
  query?: string;
}

/** კოდის მხარეს დამუშავებული განცხადებების ჭერი */
const MEMORY_PASS_CAP = 200;

function buildQuery(filters: CommunityFilters) {
  let q: FirebaseFirestore.Query = adminDb
    .collection(COLLECTIONS.communityPosts)
    .where("isHidden", "==", false)
    .where("status", "==", "active");

  if (filters.city) {
    q = q.where("city", "==", filters.city);
  }

  /* `array-contains-any` ერთ მოთხოვნაში მხოლოდ ერთხელ დაიშვება, ანუ ძებნისას
     ასაკი კოდის მხარეს გადადის. იაფი დათმობაა: ტექსტი ისედაც ბევრად მეტს
     ჭრის, ვიდრე ასაკი. */
  const candidates = filters.query?.trim()
    ? searchCandidates(filters.query)
    : null;

  if (candidates) {
    q = q.where("searchTokens", "array-contains-any", candidates);
  } else if (filters.ageGroups?.length) {
    q = q.where("ageGroups", "array-contains-any", filters.ageGroups);
  }

  const needsMemoryPass =
    Boolean(candidates) ||
    Boolean(filters.kind) ||
    Boolean(filters.parentCategoryId);

  /* ძებნის ტექსტი მოკლეა ან მხოლოდ სასვენი ნიშნებია: ვერცერთ თეგს ვერ
     დაემთხვევა, ანუ მოთხოვნა საერთოდ არ უნდა გაიგზავნოს. */
  const emptyQuery = Boolean(filters.query?.trim()) && !candidates;

  return { q, needsMemoryPass, candidates, emptyQuery };
}

/** დარჩენილი სიტყვები: ბაზა ერთი, ყველაზე გრძელი სიტყვით ჭრის */
function matchesRemainingWords(post: CommunityPublic, term: string): boolean {
  const terms = queryTerms(term);
  const tokens = post.searchTokens ?? [];
  return terms.every((item) => termMatches(tokens, item));
}

function matchesMemoryFilters(
  post: CommunityPublic,
  filters: CommunityFilters
): boolean {
  if (filters.kind && post.kind !== filters.kind) return false;
  if (
    filters.parentCategoryId &&
    post.parentCategoryId !== filters.parentCategoryId
  ) {
    return false;
  }
  /* ძებნისას ასაკი მოთხოვნიდან ამოვარდა და აქ ბრუნდება */
  if (filters.query?.trim() && filters.ageGroups?.length) {
    if (!post.ageGroups?.some((age) => filters.ageGroups?.includes(age))) {
      return false;
    }
  }
  if (filters.query?.trim() && !matchesRemainingWords(post, filters.query)) {
    return false;
  }
  return true;
}

export interface CommunityPage {
  posts: CommunityPublic[];
  total: number;
  /** ჭერს მივაღწიეთ და რიცხვი შესაძლოა არასრული იყოს */
  approximate: boolean;
}

/**
 * დაფის გვერდი.
 *
 * ძებნა ქეშირებული არ არის, იმავე მიზეზით რაც კატალოგში: გასაღებების სივრცე
 * უსასრულოა და ძებნა ისედაც ყველაზე იაფი მოთხოვნაა.
 */
export function getCommunityPage(
  filters: CommunityFilters,
  page: number,
  pageSize: number
): Promise<CommunityPage> {
  const load = () => loadCommunityPage(filters, page, pageSize);

  if (filters.query?.trim()) return load();

  const key = [
    "community:page",
    page,
    pageSize,
    filters.kind ?? "",
    filters.city ?? "",
    filters.parentCategoryId ?? "",
    (filters.ageGroups ?? []).join("+"),
  ].join(":");

  return cached(key, LIST_SECONDS, load, COMMUNITY_TAG);
}

async function loadCommunityPage(
  filters: CommunityFilters,
  page: number,
  pageSize: number
): Promise<CommunityPage> {
  const { q, needsMemoryPass, emptyQuery } = buildQuery(filters);

  if (emptyQuery) return { posts: [], total: 0, approximate: false };

  const ordered = q.orderBy("bumpedAt", "desc");

  if (!needsMemoryPass) {
    const [snap, countSnap] = await Promise.all([
      ordered
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .get(),
      q.count().get(),
    ]);

    return {
      posts: snap.docs.map(toPublic),
      total: countSnap.data().count,
      approximate: false,
    };
  }

  const snap = await ordered.limit(MEMORY_PASS_CAP).get();
  const matched = snap.docs
    .map(toPublic)
    .filter((post) => matchesMemoryFilters(post, filters));

  return {
    posts: matched.slice((page - 1) * pageSize, page * pageSize),
    total: matched.length,
    approximate: snap.size === MEMORY_PASS_CAP,
  };
}

/** ერთი განცხადება. `null` თუ არ არსებობს, დამალულია ან ვადაგასულია */
export function getCommunityPost(id: string): Promise<CommunityPublic | null> {
  return cached(
    `community:post:${id}`,
    LIST_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.communityPosts)
        .doc(id)
        .get();
      if (!snap.exists) return null;

      const post = toPublic(snap);
      /* ვადაგასული და დამალული აღარ ჩანს, `taken` კი ჩანს: გაზიარებული
         ბმული 404-ში არ უნდა ჩავარდეს და „გატანილია" თავისთავად პასუხია
         იმაზე, რისთვისაც ადამიანი გვერდზე შემოვიდა. */
      if (post.isHidden || post.status === "expired") return null;
      return post;
    },
    COMMUNITY_TAG
  );
}

/**
 * რამდენმა ნივთმა იპოვა პატრონი ბოლო თვეში.
 *
 * ეს ერთი რიცხვი დაფის სოციალური მტკიცებულებაა. ჩამრთველი „მაჩვენე
 * გატანილებიც" იმავე მიზანს ემსახურებოდა, მაგრამ ვერ მიაღწევდა: ის
 * ნაგულისხმევად გამორთულია, ხოლო ვინც ფილტრს შეეხება, უკვე დარწმუნებული
 * მომხმარებელია. ვისაც დარწმუნება სჭირდება, ის ჩამრთველამდე არ მიდის.
 *
 * `count()` აგრეგაცია ათას დოკუმენტს ერთ წაკითხვად ითვლის, ანუ ეს რიცხვი
 * პრაქტიკულად უფასოა.
 *
 * „ვეძებ" აქ **არ ითვლება** და ეს არსებითია და არა წვრილმანი. წარწერა
 * ამბობს, რომ ნივთმა პატრონი იპოვა, ანუ ის გადაცემას ითვლის და არა
 * დახურულ განცხადებებს. დახურული „ვეძებ" შეიძლება იმიტომაც დაიხურა, რომ
 * ავტორმა ნივთი მაღაზიაში იყიდა, და ასეთი ჩათვლა რიცხვს ტყუილად აქცევს.
 * ერთადერთი, რისთვისაც ეს რიცხვი არსებობს, სანდოობაა.
 */
export function getTakenCount(): Promise<number> {
  return cached(
    "community:taken",
    LIST_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.communityPosts)
        .where("kind", "in", ["giveaway", "barter"])
        .where("status", "==", "taken")
        .where("closedAt", ">=", Date.now() - COMMUNITY_DAYS * DAY_MS)
        .count()
        .get();
      return snap.data().count;
    },
    COMMUNITY_TAG
  );
}

/**
 * აქტიური განცხადებების რაოდენობა.
 *
 * ნავიგაციაში დაფის ბმული მხოლოდ მაშინ ჩანს, როცა შიგნით რამე დახვდება:
 * ცარიელ განყოფილებაში შეყვანა უარესია, ვიდრე მისი არარსებობა. იგივე წესი,
 * რაც ბლოგსა და სერვისებზე.
 */
export function getCommunityCount(): Promise<number> {
  return cached(
    "community:count",
    LIST_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.communityPosts)
        .where("isHidden", "==", false)
        .where("status", "==", "active")
        .count()
        .get();
      return snap.data().count;
    },
    COMMUNITY_TAG
  );
}

/**
 * ავტორის განცხადებები, სტატუსის მიუხედავად.
 *
 * ქეშირებული არ არის: ეს ერთი ადამიანის პირადი სიაა და სწორედ ის ეკრანია,
 * სადაც ცვლილება მაშინვე უნდა ჩანდეს.
 */
export async function getMyCommunityPosts(
  uid: string
): Promise<CommunityPublic[]> {
  const snap = await adminDb
    .collection(COLLECTIONS.communityPosts)
    .where("authorUid", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(50)
    .get();
  return snap.docs.map(toPublic);
}

/** ადმინის სია: ახლები ზემოთ, დამალულებიც */
export async function getCommunityPostsForAdmin(
  limit = 100
): Promise<CommunityPublic[]> {
  const snap = await adminDb
    .collection(COLLECTIONS.communityPosts)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();
  return snap.docs.map(toPublic);
}

/* ==========================================================================
   ღამის გასუფთავება.

   ცალკე cron არ ემატება: `/api/cron/release-expired` ისედაც ყოველდღე დადის
   და Hobby გეგმაზე განრიგების რაოდენობა შეზღუდულია. 03:00 UTC თბილისში
   დილის შვიდია, ანუ შეხსენება ადამიანურ დროს მიდის და არა ღამით.
   ========================================================================== */

/** ჭერი ერთ გაშვებაზე: ღამის სამუშაომ დღიური ლიმიტი არ უნდა დაწვას */
const SWEEP_CAP = 200;

/**
 * ვადაგასულების დახურვა და შეხსენებების დაგზავნა.
 *
 * აბრუნებს ორ რიცხვს, რომ cron-ის პასუხში ჩანდეს, რა მოხდა: ჩუმად მომუშავე
 * განრიგი, რომელიც ერთ დღეს შეწყვეტს მუშაობას, არავის შეამჩნევია.
 */
export async function sweepCommunityPosts(): Promise<{
  expired: number;
  reminded: number;
}> {
  const now = Date.now();
  const collection = adminDb.collection(COLLECTIONS.communityPosts);

  const expiredSnap = await collection
    .where("status", "==", "active")
    .where("expiresAt", "<=", now)
    .limit(SWEEP_CAP)
    .get();

  if (!expiredSnap.empty) {
    const batch = adminDb.batch();
    for (const doc of expiredSnap.docs) {
      batch.update(doc.ref, {
        status: "expired" satisfies CommunityStatus,
        updatedAt: now,
      });
    }
    await batch.commit();
  }

  /* შეხსენება: ვადამდე სამ დღეზე ნაკლები დარჩა და შეხსენება ჯერ არ
     გაგზავნილა. `remindedAt` ველი სწორედ იმისთვისაა, რომ სამ ღამეს ზედიზედ
     ერთი და იგივე შეტყობინება არ წავიდეს. */
  const soonSnap = await collection
    .where("status", "==", "active")
    .where("expiresAt", "<=", now + REMIND_BEFORE_DAYS * DAY_MS)
    .limit(SWEEP_CAP)
    .get();

  const pending = soonSnap.docs.filter(
    (doc) => !(doc.data() as { remindedAt?: number }).remindedAt
  );

  if (pending.length > 0) {
    await notify(
      pending.map((doc) => {
        const post = doc.data() as CommunityPost;
        return {
          uid: post.authorUid,
          type: "community.expiring" as const,
          title: "განცხადებას ვადა ეწურება",
          body: `„${post.title}" ${REMIND_BEFORE_DAYS} დღეში დაიხურება. თუ ნივთი ჯერ კიდევ გაქვთ, ერთი ღილაკით გაახანგრძლივეთ.`,
          href: "/community/mine",
        };
      })
    );

    const batch = adminDb.batch();
    for (const doc of pending) {
      batch.update(doc.ref, { remindedAt: now });
    }
    await batch.commit();
  }

  if (expiredSnap.size > 0) refreshCommunity();

  return { expired: expiredSnap.size, reminded: pending.length };
}
