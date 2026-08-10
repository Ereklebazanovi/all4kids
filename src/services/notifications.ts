import {
  collection,
  doc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { AppNotification } from "@/types";

/**
 * ერთდროულად რამდენი ჩამოდის.
 *
 * ზარი ისტორიის არქივი არ არის: ის ბოლო ამბებს აჩვენებს. ჭერის გარეშე
 * აქტიური ვენდორის სია თვეში ასეულობით დოკუმენტი გახდებოდა, და ყოველი
 * გახსნა სწორედ იმ ხარჯს დაუბრუნდებოდა, რომლის თავიდან ასაცილებლადაც
 * მრიცხველი დენორმალიზებულია.
 */
const FEED_LIMIT = 20;

export async function getNotifications(
  uid: string
): Promise<AppNotification[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.users, uid, COLLECTIONS.notifications),
      orderBy("createdAt", "desc"),
      fsLimit(FEED_LIMIT)
    )
  );
  return snap.docs.map((d) => ({ ...(d.data() as AppNotification), id: d.id }));
}

/**
 * ყველას მონიშვნა, სიის გახსნისთანავე.
 *
 * ცალკეული მონიშვნა განზრახ არ არსებობს. ის ნიშნავდა მრიცხველის
 * `increment(-1)`-ს ყოველ დაჭერაზე, ანუ ორ ადგილას დათვლილ ერთსა და იმავე
 * რიცხვს, რომელიც ერთი ჩავარდნილი ჩაწერის შემდეგ სამუდამოდ დაშორდებოდა
 * სიმართლეს (ან მინუსში წავიდოდა). გახსნა ნიშნავს „ვნახე", და მრიცხველი
 * ერთი ჩაწერით ნულდება.
 */
export async function markAllRead(
  uid: string,
  notes: AppNotification[]
): Promise<void> {
  const unread = notes.filter((note) => !note.read);
  if (unread.length === 0) return;

  const batch = writeBatch(db);
  for (const note of unread) {
    batch.update(
      doc(db, COLLECTIONS.users, uid, COLLECTIONS.notifications, note.id),
      { read: true }
    );
  }
  batch.update(doc(db, COLLECTIONS.users, uid), { unreadNotifications: 0 });
  await batch.commit();
}
