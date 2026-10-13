import {
  collection,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { Review } from "@/types";

/* ჩაწერა აქ არ არის და ეს განზრახაა: შეფასების უფლება შესყიდვას მოსდევს და
   მისი შემოწმება სერვერზე ხდება. კლიენტს მხოლოდ გაგზავნა და წაკითხვა რჩება. */

export async function submitReview(input: {
  targetType: "product" | "service";
  targetId: string;
  /** შეკვეთის id პროდუქტზე, ჯავშნის id სერვისზე */
  sourceId: string;
  rating: number;
  comment?: string;
}): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/reviews", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "შეფასების გაგზავნა ვერ მოხერხდა");
  }
}

/**
 * რომელი ნივთები აქვს ამ მომხმარებელს უკვე შეფასებული.
 *
 * ერთი მოთხოვნა მთელი გვერდისთვის და არა თითო ნივთზე თითო: შეკვეთების
 * გვერდზე ათეული ნივთია და თითოეულზე ცალკე შემოწმება ათი წაკითხვა იქნებოდა
 * ყოველ გახსნაზე. ჭერი იმისთვისაა, რომ ძველი მყიდველის ისტორია მოთხოვნას
 * არ გაბერავს: ღილაკის დამალვა თავაზიანობაა, ნამდვილი ბარიერი სერვერზეა და
 * მეორე შეფასებას ისედაც არ გაატარებს.
 */
export async function getMyReviewedIds(uid: string): Promise<Set<string>> {
  const q = query(
    collection(db, COLLECTIONS.reviews),
    where("authorUid", "==", uid),
    limit(200)
  );
  const snap = await getDocsFromServer(q);
  return new Set(snap.docs.map((d) => (d.data() as Review).targetId));
}

/**
 * ვენდორის შეფასებები, ახლებით.
 *
 * `vendorId` შეფასებაზე დენორმალიზებულია სწორედ ამისთვის: მის გარეშე
 * ვენდორს ჯერ ყველა თავისი პროდუქტისა და სერვისის წაკითხვა დასჭირდებოდა და
 * მერე თითოეულზე ცალკე მოთხოვნა.
 */
export async function getVendorReviews(vendorId: string): Promise<Review[]> {
  const q = query(
    collection(db, COLLECTIONS.reviews),
    where("vendorId", "==", vendorId),
    orderBy("createdAt", "desc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocsFromServer(q);
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Review);
}

/** ბოლო შეფასებები ადმინისთვის. ერთი ფანჯარა, დალაგებული ახლებით. */
export async function getRecentReviews(): Promise<Review[]> {
  const q = query(
    collection(db, COLLECTIONS.reviews),
    orderBy("createdAt", "desc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocsFromServer(q);
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Review);
}

/**
 * შეფასების წაშლა ადმინის მიერ.
 *
 * API-ზე გადის და არა პირდაპირ Firestore-ში: წაშლას საშუალოს გადათვლა
 * მოსდევს და ორივე ერთ ტრანზაქციაში უნდა მოხდეს.
 */
export async function deleteReview(reviewId: string): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/reviews/delete", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reviewId }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
}
