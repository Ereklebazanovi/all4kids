import {
  collection,
  doc,
  getDocsFromServer as getDocs,
  limit as fsLimit,
  orderBy,
  query,
  runTransaction,
  startAfter,
  type QueryDocumentSnapshot,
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

/** სად გაგრძელდეს „მეტის ჩვენება". `null`: მეტი აღარაფერია. */
export type NotificationCursor = QueryDocumentSnapshot | null;

/**
 * ერთი გვერდი, ახლებით. `after` წინა გვერდის ბოლო დოკუმენტია და არა
 * მისი თარიღი: ერთ მილიწამში დაწერილი ორი შეტყობინებიდან თარიღით
 * გაგრძელება ერთს გამოტოვებდა.
 */
export async function getNotifications(
  uid: string,
  after?: QueryDocumentSnapshot
): Promise<{ notes: AppNotification[]; cursor: NotificationCursor }> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.users, uid, COLLECTIONS.notifications),
      orderBy("createdAt", "desc"),
      ...(after ? [startAfter(after)] : []),
      fsLimit(FEED_LIMIT)
    )
  );
  return {
    notes: snap.docs.map((d) => ({ ...(d.data() as AppNotification), id: d.id })),
    cursor: snap.docs.length === FEED_LIMIT ? snap.docs[snap.docs.length - 1] : null,
  };
}

/**
 * ნაჩვენების მონიშვნა წაკითხულად.
 *
 * ადრე გახსნა მრიცხველს ნულზე წერდა, თუმცა სიაში მხოლოდ ბოლო ოცი ჩანდა:
 * 37 წაუკითხავიდან 17 ისე „იკითხებოდა", რომ ადამიანს არ უნახავს (j6-admin
 * AD12). ახლა მრიცხველი ზუსტად იმდენით მცირდება, რამდენიც მართლა
 * მოინიშნა, ძველები კი „მეტის ჩვენებით" ჩანს.
 *
 * ტრანზაქციაშია, რადგან ერთი და იგივე სია ორ ჩანართში შეიძლება ერთდროულად
 * გაიხსნას: ორივე ერთსა და იმავე ჩანაწერს დათვლიდა და მრიცხველს ორჯერ
 * დააკლებდა. ტრანზაქცია ხელახლა კითხულობს, რა არის ჯერ ისევ წაუკითხავი,
 * და მხოლოდ მას ითვლის. ცალკეული დაჭერით მონიშვნა კვლავ განზრახ არ
 * არსებობს: ნახვა ნიშნავს „ვნახე".
 */
export async function markShownRead(
  uid: string,
  notes: AppNotification[]
): Promise<void> {
  const unread = notes.filter((note) => !note.read);
  if (unread.length === 0) return;

  const userRef = doc(db, COLLECTIONS.users, uid);
  const refs = unread.map((note) =>
    doc(db, COLLECTIONS.users, uid, COLLECTIONS.notifications, note.id)
  );

  await runTransaction(db, async (tx) => {
    const [userSnap, ...snaps] = await Promise.all([
      tx.get(userRef),
      ...refs.map((ref) => tx.get(ref)),
    ]);
    const fresh = snaps.filter((snap) => snap.exists() && snap.data().read !== true);
    if (fresh.length === 0) return;

    for (const snap of fresh) tx.update(snap.ref, { read: true });
    const current = Number(userSnap.data()?.unreadNotifications ?? 0);
    tx.update(userRef, {
      unreadNotifications: Math.max(0, (Number.isFinite(current) ? current : 0) - fresh.length),
    });
  });
}
