import "server-only";

import { createHash } from "node:crypto";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { PushSubscription } from "@/lib/server/push";

/* ==========================================================================
   Push გამოწერების შენახვა.

   `users/{uid}/pushSubscriptions/{id}` ქვეკოლექცია და არა მასივი
   მომხმარებლის დოკუმენტზე. მასივი უფრო იაფი იქნებოდა (`notify()` ამ
   დოკუმენტს ისედაც კითხულობს), მაგრამ ორი მიზეზი მას აჯობებს.

   პირველი, `AuthContext` მომხმარებლის დოკუმენტს `onSnapshot`-ით უსმენს.
   მასივი ნიშნავს, რომ თითოეული მოწყობილობის გასაღებები ბრაუზერში მიდის
   პროფილის ყოველი ცვლილებისას, სამუდამოდ.

   მეორე, `firestore.rules` მომხმარებელს საკუთარი დოკუმენტის რედაქტირებას
   უშვებს (როლის გარდა). ანუ მასივი კლიენტიდან წაშლადი იქნებოდა, და
   პროფილის შენახვის ერთი დაუდევარი `updateDoc` ყველა გამოწერას გააქრობდა.
   ქვეკოლექციაზე წესი პირდაპირ კრძალავს ჩაწერას, ისევე როგორც
   შეტყობინებებზე.

   დოკუმენტის id მისამართის ჰეშია და არა შემთხვევითი: ერთი და იგივე
   ბრაუზერი ხელახლა გამოწერისას იმავე ჩანაწერს გადააწერს და დუბლიკატები
   არ გაჩნდება.
   ========================================================================== */

/**
 * რამდენი მოწყობილობა ერთ ადამიანზე.
 *
 * ჭერი იმიტომ, რომ ყოველი შეტყობინება ყველა ჩანაწერზე ერთ HTTP მოთხოვნას
 * ნიშნავს. ხუთი მოწყობილობა (ტელეფონი, სამსახური, სახლი) ნებისმიერი
 * ნამდვილი ადამიანისთვის საკმარისზე მეტია.
 */
const MAX_DEVICES = 5;

export interface StoredSubscription extends PushSubscription {
  id: string;
  createdAt: number;
}

function subscriptionId(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
}

function collection(uid: string) {
  return adminDb
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection(COLLECTIONS.pushSubscriptions);
}

/** ახალი მოწყობილობის დამატება ან არსებულის განახლება */
export async function savePushSubscription(
  uid: string,
  subscription: PushSubscription
): Promise<void> {
  const id = subscriptionId(subscription.endpoint);
  await collection(uid).doc(id).set({
    id,
    endpoint: subscription.endpoint,
    p256dh: subscription.p256dh,
    auth: subscription.auth,
    createdAt: Date.now(),
  });

  /* ჭერზე გასვლისას ყველაზე ძველი ჩანაწერები იშლება. ეს ხდება ჩაწერის
     შემდეგ და არა მის ნაცვლად: ახალი მოწყობილობა ყოველთვის რჩება. */
  const snap = await collection(uid).orderBy("createdAt", "desc").get();
  if (snap.size <= MAX_DEVICES) return;

  const batch = adminDb.batch();
  for (const doc of snap.docs.slice(MAX_DEVICES)) batch.delete(doc.ref);
  await batch.commit();
}

export async function removePushSubscription(
  uid: string,
  endpoint: string
): Promise<void> {
  await collection(uid).doc(subscriptionId(endpoint)).delete();
}

/** ვის მოწყობილობებზე უნდა წავიდეს შეტყობინება */
export async function getPushSubscriptions(
  uid: string
): Promise<StoredSubscription[]> {
  const snap = await collection(uid).limit(MAX_DEVICES).get();
  return snap.docs.map((doc) => doc.data() as StoredSubscription);
}

/**
 * მკვდარი ჩანაწერის წაშლა.
 *
 * ბრაუზერი გამოწერას თავად აუქმებს, როცა მომხმარებელი ნებართვას ხსნის ან
 * აპლიკაციას შლის, და ამის შესახებ ჩვენ არავინ გვატყობინებს: ვიგებთ
 * მხოლოდ გაგზავნის მცდელობისას, 404-ით ან 410-ით. თუ ასეთ ჩანაწერს არ
 * ვშლით, ისინი გროვდება და ყოველი შეტყობინება სულ უფრო მეტ უშედეგო
 * მოთხოვნას აგზავნის.
 */
export async function dropPushSubscription(
  uid: string,
  id: string
): Promise<void> {
  await collection(uid).doc(id).delete().catch(() => {});
}
