import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { BLOG_TAG, LIST_SECONDS, cached } from "@/lib/server/cache";
import type { BlogPost } from "@/types";

/* ==========================================================================
   ბლოგის საჯარო წაკითხვა.

   იგივე ხარჯის დისციპლინა, რაც კატალოგში: ფილტრი მოთხოვნაშია, გვერდი
   `limit`-ით მოდის, რიცხვი `count()` აგრეგაციით ითვლება, და ყველა წაკითხვა
   ქეშს გადის, რადგან ბლოგის გვერდი ყველა ვიზიტორისთვის ერთი და იგივეა.

   ერთი განსხვავება არსებითია და ის `select`-ია. სტატიის ტექსტი ათიათასობით
   სიმბოლოა, სია კი მას არ აჩვენებს. Firestore დოკუმენტების რაოდენობით
   ბილინგდება და არა ბაიტებით, ანუ ფული აქ არ იზოგება, დრო და მეხსიერება კი
   იზოგება: ოცი სტატიის სრული ტექსტი ერთ პასუხში ნახევარი მეგაბაიტია, და ის
   `unstable_cache`-ში სწორედ ისე ჩაწერილი დარჩებოდა.

   `where("published", "==", true)` ყველა მოთხოვნაშია და ეს ერთადერთი ბარიერია
   ჩანახატებს შორის: `firestore.rules`-ის წესი კლიენტს იცავს, ეს კი სერვერის
   მხარეს, სადაც Admin SDK წესებს გვერდს უვლის.
   ========================================================================== */

/** სიაში რა ველები სჭირდება ბარათს. ტექსტი განზრახ არ არის */
const LIST_FIELDS = [
  "title",
  "slug",
  "excerpt",
  "coverImage",
  "authorName",
  "published",
  "publishedAt",
  "readMinutes",
  "createdAt",
  "updatedAt",
] as const;

/** სიის ჩანაწერი: სტატია ტექსტის გარეშე */
export type BlogListItem = Omit<BlogPost, "contentHtml">;

function toListItem(doc: FirebaseFirestore.QueryDocumentSnapshot): BlogListItem {
  return { ...(doc.data() as Omit<BlogListItem, "id">), id: doc.id };
}

export interface BlogPage {
  posts: BlogListItem[];
  total: number;
}

/**
 * გამოქვეყნებული სტატიების გვერდი.
 *
 * `publishedAt`-ით და არა `createdAt`-ით: სტატია, რომელიც იანვარში დაიწყო და
 * მარტში გამოქვეყნდა, სიის თავში უნდა იყოს. სწორედ ამიტომ არსებობს ეს ველი.
 */
export function getBlogPage(page: number, pageSize: number): Promise<BlogPage> {
  return cached(
    `blog:page:${page}:${pageSize}`,
    LIST_SECONDS,
    async () => {
      const base = adminDb
        .collection(COLLECTIONS.blogPosts)
        .where("published", "==", true);

      const [snap, countSnap] = await Promise.all([
        base
          .orderBy("publishedAt", "desc")
          .offset((page - 1) * pageSize)
          .limit(pageSize)
          .select(...LIST_FIELDS)
          .get(),
        base.count().get(),
      ]);

      return {
        posts: snap.docs.map(toListItem),
        total: countSnap.data().count,
      };
    },
    BLOG_TAG
  );
}

/**
 * ერთი სტატია მისამართით.
 *
 * ქეშირებულია სიის ვადით: სტატიის გვერდი ყველასთვის ერთია და მისი ცვლილება
 * `refreshBlog()`-ს ისედაც გადის, ანუ ვადა მხოლოდ ბოლო ბადეა.
 *
 * `null` ორ შემთხვევაში: არ არსებობს, ან ჩანახატია. მეორეს განზრახ არ ვასხვავებთ
 * გვერდზე: ჩანახატის მისამართზე „ჯერ არ გამოქვეყნებულა" მისი არსებობის დადასტურებაა.
 */
export function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* არასწორი კოდირება, ვიყენებთ თავდაპირველს */
  }

  return cached(
    `blog:post:${decoded}`,
    LIST_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.blogPosts)
        .where("slug", "==", decoded)
        .where("published", "==", true)
        .limit(1)
        .get();

      if (snap.empty) return null;
      const doc = snap.docs[0];
      return { ...(doc.data() as Omit<BlogPost, "id">), id: doc.id };
    },
    BLOG_TAG
  );
}

/**
 * მომდევნო სტატიები სტატიის ბოლოს.
 *
 * ერთი მიზეზით არსებობს და ის SEO-ა: ბლოგში შესული მკითხველი ჩიხში არ უნდა
 * აღმოჩნდეს, ხოლო შიდა ბმული სწორედ ის სიგნალია, რომლითაც Google ახალ სტატიას
 * პოულობს. `limit + 1` იმიტომ, რომ მიმდინარე სტატია შედეგში ხვდება და მისი
 * ამოღების შემდეგ სია არ უნდა შემოკლდეს.
 */
export function getMoreBlogPosts(
  excludeId: string,
  limit = 3
): Promise<BlogListItem[]> {
  return cached(
    `blog:more:${excludeId}:${limit}`,
    LIST_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.blogPosts)
        .where("published", "==", true)
        .orderBy("publishedAt", "desc")
        .limit(limit + 1)
        .select(...LIST_FIELDS)
        .get();

      return snap.docs
        .map(toListItem)
        .filter((post) => post.id !== excludeId)
        .slice(0, limit);
    },
    BLOG_TAG
  );
}

/**
 * რამდენი გამოქვეყნებული სტატიაა.
 *
 * ზედა ზოლში და ფუტერში ბლოგის ბმული მხოლოდ მაშინ ჩანს, როცა შიგნით რამე
 * დახვდება: ცარიელ განყოფილებაში შეყვანა უარესია, ვიდრე მისი არარსებობა.
 * იგივე წესი, რაც სერვისებზე.
 */
export function getBlogCount(): Promise<number> {
  return cached(
    "blog:count",
    LIST_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.blogPosts)
        .where("published", "==", true)
        .count()
        .get();
      return snap.data().count;
    },
    BLOG_TAG
  );
}

/** რუკის ჭერი. სტატია პროდუქტზე გაცილებით ნაკლებია */
export const SITEMAP_BLOG_CAP = 500;

const SITEMAP_SECONDS = 86_400;

export interface SitemapBlogPost {
  slug: string;
  updatedAt: number;
}

export function getSitemapBlogPosts(): Promise<SitemapBlogPost[]> {
  return cached(
    "blog:sitemap",
    SITEMAP_SECONDS,
    async () => {
      const snap = await adminDb
        .collection(COLLECTIONS.blogPosts)
        .where("published", "==", true)
        .orderBy("publishedAt", "desc")
        .limit(SITEMAP_BLOG_CAP)
        .select("slug", "updatedAt")
        .get();

      return snap.docs
        .map((doc) => doc.data() as Partial<BlogPost>)
        .filter((data): data is BlogPost => Boolean(data.slug))
        .map((data) => ({
          slug: data.slug,
          updatedAt: data.updatedAt ?? Date.now(),
        }));
    },
    BLOG_TAG
  );
}
