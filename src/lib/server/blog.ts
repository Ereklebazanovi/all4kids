import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { refreshBlog } from "@/lib/server/cache";
import {
  htmlToText,
  readingMinutes,
  sanitizeHtml,
} from "@/lib/html-sanitize.mjs";
import {
  excerptFromText,
  validateBlogPost,
  type BlogPostInput,
} from "@/lib/blog-input";
import { makeSlug } from "@/lib/slug";
import type { BlogPost } from "@/types";

/* ==========================================================================
   ბლოგის ჩაწერა.

   რატომ სერვერზე. ეს არ არის „ფულის" ჩაწერა, მაგრამ იმავე წესს ემორჩილება:
   `contentHtml` ერთადერთი ველია პროექტში, რომელიც გვერდზე მარკირებად იქცევა,
   ანუ მისი გაფილტვრა ჩაწერის ერთადერთ გზაზე უნდა იდგეს. ბრაუზერში გაფილტვრა
   არაფერს იცავს: ბრაუზერი მომხმარებლის ხელშია და `firestore.rules` ტეგებს ვერ
   ამოწმებს. ამიტომ `blogPosts` კლიენტისთვის ჩაწერაზე დახურულია და ყველა
   ცვლილება `/api/admin/blog`-ს გადის.

   რა ივსება მხოლოდ აქ და ფორმის შემონატანიდან არასდროს: `slug`,
   `publishedAt`, `readMinutes`, `excerpt` (თუ ცარიელია) და `contentHtml`-ის
   გაფილტრული ვერსია. ფორმას ამათგან არცერთის კარნახი არ შეუძლია.

   `authorName` განზრახ **არ** არის ამ სიაში. ის ერთ დროს ადმინის ანგარიშიდან
   იწერებოდა, რაც არასწორი აღმოჩნდა: ანგარიშს სისტემის მმართველი ხსნის და
   არა ტექსტის ავტორი. ახლა ის ჩვეულებრივი, არჩევითი ველია ფორმაში.
   ========================================================================== */

export class BlogError extends Error {}

/** ერთი მიზეზი, ერთი ადგილი: შეცდომის ტექსტი პირდაპირ ადმინს ჩანს */
function fail(message: string): never {
  throw new BlogError(message);
}

function toPost(
  doc: FirebaseFirestore.DocumentSnapshot | FirebaseFirestore.QueryDocumentSnapshot
): BlogPost {
  return { ...(doc.data() as Omit<BlogPost, "id">), id: doc.id };
}

/**
 * მისამართის ნაწილი სათაურიდან.
 *
 * `makeSlug` ბოლოში შემთხვევით ხუთ სიმბოლოს ამატებს, ანუ ორი ერთნაირი სათაური
 * ერთმანეთს არ ეჯახება და უნიკალურობის შემოწმებაც არ სჭირდება. პროდუქტზე ეს
 * კარგია, სტატიაზე კი მისამართი ადამიანისთვისაა და `-a7f3k` მას ამახინჯებს,
 * ამიტომ ჯერ სუფთა ვარიანტს ვცდით და შემთხვევით ბოლოს მაშინ ვამატებთ, როცა
 * ის მართლა დაკავებულია.
 *
 * ერთი წაკითხვა თითო შენახვაზე: ეს ის ადგილია, სადაც სუფთა მისამართი
 * გაცილებით მეტად ღირს.
 */
async function uniqueSlug(title: string, excludeId?: string): Promise<string> {
  const withSuffix = makeSlug(title);
  /* `makeSlug` თავად აწებებს ბოლოს, ჩვენ კი ჯერ მის გარეშე ვცდით */
  const base = withSuffix.replace(/-[a-z0-9]{5}$/, "");
  if (!base) return withSuffix;

  const snap = await adminDb
    .collection(COLLECTIONS.blogPosts)
    .where("slug", "==", base)
    .limit(1)
    .get();

  const taken = snap.docs.some((doc) => doc.id !== excludeId);
  return taken ? withSuffix : base;
}

/** საერთო ნაწილი შექმნასა და რედაქტირებაზე */
function prepare(input: BlogPostInput) {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? "";
  const contentHtml = sanitizeHtml(input.contentHtml, cloudName);
  const text = htmlToText(contentHtml);

  /* შემოწმება **გაფილტვრის შემდეგ** ითვლის სიგრძეს და არა მანამდე: სხვა
     საიტიდან ჩასმული ტექსტი ხანდახან ათასობით სიმბოლოს `<span>`-ს მოაქვს,
     ანუ ნედლ HTML-ზე დათვლილი სიგრძე ცარიელ სტატიასაც გაატარებდა. */
  const problem = validateBlogPost(input, text.length);
  if (problem) fail(problem);

  const excerpt = input.excerpt.trim() || excerptFromText(text);

  return {
    title: input.title.trim(),
    contentHtml,
    excerpt,
    readMinutes: readingMinutes(contentHtml),
    published: input.published,
    /* ცარიელი არჩევითი ველი ბაზაში საერთოდ არ იწერება: `undefined`-ს
       Firestore უარს ამბობს, ცარიელი სტრიქონი კი მოგვიანებით `?? title`-ს
       აზრს დაუკარგავდა. */
    ...(input.coverImage ? { coverImage: input.coverImage } : {}),
    ...(input.metaTitle?.trim() ? { metaTitle: input.metaTitle.trim() } : {}),
    ...(input.metaDescription?.trim()
      ? { metaDescription: input.metaDescription.trim() }
      : {}),
  };
}

/**
 * ხელმოწერა.
 *
 * ცალკე ფუნქციაა, რადგან შექმნა და რედაქტირება მას სხვადასხვანაირად წერენ.
 * ახალ დოკუმენტში ცარიელი ველი უბრალოდ არ იწერება, არსებულში კი ის უნდა
 * **წაიშალოს**: ადმინმა შეიძლება სახელი წაშალოს, და გამოტოვება ძველ
 * მნიშვნელობას ბაზაში დატოვებდა, ანუ სტატია ისევ ხელმოწერილი გამოჩნდებოდა.
 * `FieldValue.delete()` კი მხოლოდ `update()`-ში მუშაობს და `add()`-ში
 * შეცდომას აგდებს, ამიტომ ორი გზა ერთი არ ხდება.
 */
function authorFor(input: BlogPostInput): string {
  return input.authorName?.trim() ?? "";
}

/** ახალი სტატია. აბრუნებს დოკუმენტის იდენტიფიკატორს */
export async function createBlogPost(
  input: BlogPostInput
): Promise<{ id: string; slug: string }> {
  const fields = prepare(input);
  const slug = await uniqueSlug(fields.title);
  const now = Date.now();
  const author = authorFor(input);

  const ref = await adminDb.collection(COLLECTIONS.blogPosts).add({
    ...fields,
    slug,
    ...(author ? { authorName: author } : {}),
    publishedAt: fields.published ? now : null,
    createdAt: now,
    updatedAt: now,
  });

  refreshBlog();
  return { id: ref.id, slug };
}

/**
 * არსებული სტატიის ცვლილება.
 *
 * მისამართი მხოლოდ მაშინ იცვლება, როცა სტატია ჯერ არ გამოქვეყნებულა.
 * გამოქვეყნებულის მისამართის შეცვლა ნიშნავს, რომ ყველა გარე ბმული და Google-ის
 * ინდექსში მოხვედრილი ჩანაწერი 404-ზე მიდის, ანუ SEO-ს სწორედ იმას ვუშლით,
 * რისთვისაც ბლოგი არსებობს. სათაურის რედაქტირება უფრო ხშირია, ვიდრე გვეგონა,
 * და ის მისამართს არ უნდა ეხებოდეს.
 */
export async function updateBlogPost(
  id: string,
  input: BlogPostInput
): Promise<{ slug: string }> {
  const ref = adminDb.collection(COLLECTIONS.blogPosts).doc(id);
  const snap = await ref.get();
  if (!snap.exists) fail("სტატია ვერ მოიძებნა.");

  const existing = toPost(snap);
  const fields = prepare(input);

  /* ერთხელ გამოქვეყნებულს თარიღი აღარ ეცვლება, მათ შორის დამალვა-გამოქვეყნების
     შემდეგაც: სია თარიღით ეწყობა და ერთი შესწორება ორწლიან სტატიას თავში
     ატანდა. */
  const publishedAt =
    fields.published && existing.publishedAt === null
      ? Date.now()
      : existing.publishedAt;

  const slug = existing.publishedAt
    ? existing.slug
    : await uniqueSlug(fields.title, id);

  const author = authorFor(input);

  await ref.update({
    ...fields,
    slug,
    /* ცარიელი ხელმოწერა ველს შლის და არა ცარიელ სტრიქონს წერს: გვერდი
       „არსებობს თუ არა" კითხვას სვამს და არა „ცარიელია თუ არა". */
    authorName: author ? author : FieldValue.delete(),
    publishedAt,
    updatedAt: Date.now(),
  });

  refreshBlog();
  return { slug };
}

export async function deleteBlogPost(id: string): Promise<void> {
  await adminDb.collection(COLLECTIONS.blogPosts).doc(id).delete();
  refreshBlog();
}

/**
 * გამოქვეყნება და დამალვა ერთი ღილაკით.
 *
 * ცალკე გზა და არა `updateBlogPost`-ის ნაწილი: ადმინი სიიდან აჭერს და მთელი
 * ტექსტის უკან გაგზავნა ამისთვის აბსურდია.
 *
 * ტრანზაქციაში, რადგან `publishedAt` არსებულ მნიშვნელობას კითხულობს: ორი
 * პარალელური დაჭერა (ან ორჯერ დაწკაპუნებული ღილაკი) მას თავიდან დაწერდა და
 * გამოქვეყნების თარიღი ყოველ ჩართვა-გამორთვაზე გადაიწევდა.
 */
export async function setBlogPostPublished(
  id: string,
  published: boolean
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.blogPosts).doc(id);

  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("სტატია ვერ მოიძებნა.");

    const existing = snap.data() as Omit<BlogPost, "id">;
    tx.update(ref, {
      published,
      publishedAt:
        published && !existing.publishedAt ? Date.now() : existing.publishedAt ?? null,
      updatedAt: Date.now(),
    });
  });

  refreshBlog();
}

/* ადმინის წაკითხვა აქ განზრახ არ არის. სტატიის სია და რედაქტირებადი სტატია
   ბრაუზერიდან იკითხება (`src/services/blog.ts`), ისევე როგორც პანელის
   დანარჩენი სიები: `firestore.rules` ადმინს ჩანახატების **წაკითხვას** რთავს
   და მხოლოდ ჩაწერას კეტავს. ჩაწერა ის ნაწილია, რომელსაც გაფილტვრა სჭირდება. */
