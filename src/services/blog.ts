import {
  collection,
  doc,
  getDocFromServer as getDoc,
  getDocsFromServer as getDocs,
  limit as fbLimit,
  orderBy,
  query,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { BlogPostInput } from "@/lib/blog-input";
import type { BlogPost } from "@/types";

/* ==========================================================================
   ბლოგი ადმინის პანელისთვის.

   წაკითხვა პირდაპირ ბაზიდან, ისევე როგორც პანელის დანარჩენი სიები: ჩანახატების
   კითხვა `firestore.rules`-ში ადმინზეა გახსნილი და ეს უსაფრთხოა, რადგან
   კითხვისას მარკირება არ სრულდება.

   ჩაწერა კი მხოლოდ `/api/admin/blog`-ის გავლით. `contentHtml` გვერდზე
   მარკირებად იქცევა, ანუ მისი გაფილტვრა ჩაწერის ერთადერთ გზაზე უნდა იდგეს:
   ბრაუზერში გაფილტვრა არაფერს იცავს, `firestore.rules` კი ტეგებს ვერ ამოწმებს.
   ========================================================================== */

/** სია, ჩანახატებიც და გამოქვეყნებულებიც. ლაგდება შექმნის თარიღით */
export async function getBlogPostsForAdmin(): Promise<BlogPost[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.blogPosts),
      orderBy("createdAt", "desc"),
      fbLimit(PANEL_LIMIT)
    )
  );
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as BlogPost);
}

/** ერთი სტატია რედაქტირებისთვის, სტატუსის მიუხედავად */
export async function getBlogPostForAdmin(id: string): Promise<BlogPost | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.blogPosts, id));
  return snap.exists() ? ({ ...snap.data(), id: snap.id } as BlogPost) : null;
}

/** ერთი გზა სერვერამდე. შეცდომის ტექსტი სერვერიდან მოდის და ეკრანზე გამოსატანია */
async function call<T>(
  method: "POST" | "PATCH" | "DELETE",
  body: unknown
): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/blog", {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  return data as T;
}

export function createBlogPost(
  input: BlogPostInput
): Promise<{ id: string; slug: string }> {
  return call("POST", input);
}

export function updateBlogPost(
  id: string,
  input: BlogPostInput
): Promise<{ slug: string }> {
  return call("PATCH", { id, ...input });
}

/**
 * გამოქვეყნება და დამალვა სიიდან.
 *
 * `contentHtml` განზრახ არ იგზავნება: სწორედ მისი არყოფნით ხვდება სერვერი, რომ
 * ეს სტატუსის ცვლილებაა და არა რედაქტირება. ტექსტის უკან გაგზავნა ერთი
 * ლოგიკური ველისთვის ზედმეტია, და უარესიც: სიაში ტექსტი ხელთ არ გვაქვს.
 */
export function setBlogPostPublished(
  id: string,
  published: boolean
): Promise<{ ok: true }> {
  return call("PATCH", { id, published });
}

export function deleteBlogPost(id: string): Promise<{ ok: true }> {
  return call("DELETE", { id });
}
