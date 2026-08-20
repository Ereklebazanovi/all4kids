import { auth } from "@/lib/firebase/clientApp";
import type { CommunityPostInput } from "@/lib/community-input";
import type { CommunityPost, CommunityStatus } from "@/types";

/** სია ისე, როგორც სერვერი გასცემს: ნომრის გარეშე */
export type CommunityListItem = Omit<CommunityPost, "contactPhone">;

/* ==========================================================================
   დაფა ბრაუზერის მხრიდან.

   წაკითხვა აქ არ არის: სია და განცხადების გვერდი სერვერზე იხატება, რადგან
   ისინი ყველასთვის ერთია და ქეშს გადის. აქ მხოლოდ მოქმედებებია, და ყველა
   მათგანი `/api/community`-ს მიდის: `firestore.rules` ამ კოლექციაზე
   ბრაუზერის ჩაწერას საერთოდ არ იღებს.
   ========================================================================== */

async function call<T>(
  method: "POST" | "PATCH" | "DELETE",
  body: unknown
): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/community", {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    /* შეცდომის ტექსტი სერვერიდან მოდის და პირდაპირ ეკრანზე გამოსატანია:
       „ერთდროულად სამი განცხადება შეიძლება" ზუსტად ის წინადადებაა, რომელიც
       ავტორმა უნდა წაიკითხოს. */
    throw new Error(data.error || "ოპერაცია ვერ შესრულდა");
  }
  return data as T;
}

/**
 * ჩემი განცხადებები.
 *
 * სერვერიდან და არა პირდაპირ Firestore-იდან, როგორც პანელის სხვა სიები:
 * `contactPhone` დოკუმენტში ზის და წესებს წაკითხვის ველებად დაშლა არ
 * შეუძლიათ, ანუ ამ კოლექციაზე კლიენტის წაკითხვა საერთოდ დახურულია.
 */
export async function getMyCommunityPosts(): Promise<CommunityListItem[]> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/community", {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "სია ვერ ჩაიტვირთა");
  return data.posts as CommunityListItem[];
}

export function createCommunityPost(input: CommunityPostInput) {
  return call<{ id: string }>("POST", input);
}

export function updateCommunityPost(id: string, input: CommunityPostInput) {
  return call<{ ok: true }>("PATCH", { id, ...input });
}

/** „გატანილია" და უკან */
export function setCommunityStatus(id: string, status: CommunityStatus) {
  return call<{ ok: true }>("PATCH", { id, status });
}

/** ვადის გახანგრძლივება, შინაარსის შეცვლის გარეშე */
export function renewCommunityPost(id: string) {
  return call<{ ok: true }>("PATCH", { id, action: "renew" });
}

export function deleteCommunityPost(id: string) {
  return call<{ ok: true }>("DELETE", { id });
}

/* --- მოდერაცია. ცალკე მარშრუტი, რადგან უფლებაც სხვაა --- */

async function callAdmin(
  method: "PATCH" | "DELETE",
  body: unknown
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/community", {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "ოპერაცია ვერ შესრულდა");
  }
}

/** მოდერაციის სია, იმავე მიზეზით სერვერიდან */
export async function getCommunityPostsForAdmin(): Promise<CommunityListItem[]> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/community", {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "სია ვერ ჩაიტვირთა");
  return data.posts as CommunityListItem[];
}

/** დამალვა და დაბრუნება. ჩვეულებრივი მოდერაციული მოქმედება */
export function setCommunityHidden(id: string, hidden: boolean) {
  return callAdmin("PATCH", { id, hidden });
}

/** წაშლა ადმინის მიერ. მხოლოდ სპამისთვის */
export function removeCommunityPost(id: string) {
  return callAdmin("DELETE", { id });
}

/**
 * საკონტაქტო ნომერი.
 *
 * ცალკე მოთხოვნით და არა გვერდთან ერთად: სერვერზე დახატულ HTML-ში ნომერი
 * არ არის, თორემ „მხოლოდ ავტორიზებულს ეჩვენება" გვერდის კოდის ერთი
 * დათვალიერებით შემოვლებადი იქნებოდა.
 */
export async function getContactPhone(id: string): Promise<string> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(
    `/api/community/contact?id=${encodeURIComponent(id)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "ნომერი ვერ ჩაიტვირთა");
  return data.phone as string;
}
