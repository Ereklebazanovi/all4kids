import "server-only";

import { after } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { sendEmail } from "@/lib/server/email";
import { pushEnabled, sendPush } from "@/lib/server/push";
import {
  dropPushSubscription,
  getPushSubscriptions,
} from "@/lib/server/push-store";
import type { NotificationType, User } from "@/types";

export interface NotifyEntry {
  /** ვის მიდის */
  uid: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  /**
   * ფოსტა პირდაპირ, ანგარიშის გვერდის ავლით.
   *
   * სტუმრად ყიდვისას `users/{uid}` არ არსებობს, ანუ მისამართი ვერსაიდან
   * წაიკითხება. შეკვეთაში კი ის წერია და სავალდებულოც არის. ასეთ ადამიანს
   * წერილი **ერთადერთი** კვალია, რაც შესყიდვისგან რჩება: საიტზე შეკვეთების
   * გვერდი მას არ აქვს.
   */
  email?: string;
  /**
   * დამატებითი სტრიქონები მხოლოდ წერილისთვის.
   *
   * ზარის სიაში გრძელი ჩამონათვალი უადგილოა, წერილში კი სწორედ ის არის
   * საჭირო: მყიდველს უნდა ეწეროს, რა იყიდა. სათაური და ტექსტი ორივე არხზე
   * ერთი და იგივე რჩება, ანუ ეს გაგრძელებაა და არა მეორე შეტყობინება.
   */
  lines?: string[];
}

/**
 * შეტყობინებების ერთადერთი შესასვლელი.
 *
 * **არასდროს ვიძახებთ ფულის ტრანზაქციის შიგნით.** ჯერ commit, მერე
 * შეტყობინება. მიზეზი მარტივია: შეტყობინების ჩავარდნამ გადახდა უკან არ უნდა
 * დააბრუნოს. ამიტომ ეს ფუნქცია არასდროს აგდებს შეცდომას, მხოლოდ ჟურნალში
 * წერს. გამომძახებელს `await`-იც კი არ სჭირდება, თუ პასუხს არ ელოდება.
 *
 * ორი ჩანაწერი კეთდება ერთ batch-ში: თავად შეტყობინება ქვეკოლექციაში და
 * წაუკითხავების მრიცხველი `users/{uid}`-ზე. მრიცხველი დენორმალიზებულია
 * განზრახ: პროფილს `AuthContext` ისედაც `onSnapshot`-ით უსმენს, ანუ ციფრი
 * უკვე ღია არხით მოდის და პანელის გახსნა ახალ წაკითხვას არ ამატებს. თუ ის
 * ცალკე დაითვლებოდა, ყოველი გვერდი ერთ აგრეგაციას მაინც გადაიხდიდა.
 *
 * მიმღები ჯერ მოწმდება, არსებობს თუ არა. სტუმრად ყიდვისას `users/{uid}`
 * დოკუმენტი არ არსებობს, `set(merge)` კი მას შექმნიდა როლის გარეშე და
 * პროფილი ნახევრად შევსებული გამოჩნდებოდა.
 */
export async function notify(entries: NotifyEntry[]): Promise<void> {
  if (entries.length === 0) return;

  try {
    const uids = [...new Set(entries.map((entry) => entry.uid))];
    const snaps = await adminDb.getAll(
      ...uids.map((uid) => adminDb.collection(COLLECTIONS.users).doc(uid))
    );
    const known = new Set(
      snaps.filter((snap) => snap.exists).map((snap) => snap.id)
    );

    /* ფოსტის მისამართები იმავე წაკითხვიდან: მიმღების დოკუმენტი ისედაც
       ხელთაა, ანუ მეორე არხი დამატებით არც ერთ წაკითხვას არ ღირს. */
    const emails = new Map<string, string>();
    for (const snap of snaps) {
      const email = snap.exists ? (snap.data() as User).email?.trim() : "";
      if (email) emails.set(snap.id, email);
    }

    const batch = adminDb.batch();
    const now = Date.now();
    let written = 0;

    for (const entry of entries) {
      if (!known.has(entry.uid)) continue;

      const userRef = adminDb.collection(COLLECTIONS.users).doc(entry.uid);
      const noteRef = userRef.collection(COLLECTIONS.notifications).doc();

      batch.set(noteRef, {
        id: noteRef.id,
        type: entry.type,
        title: entry.title,
        body: entry.body,
        ...(entry.href ? { href: entry.href } : {}),
        read: false,
        createdAt: now,
      });
      batch.update(userRef, {
        unreadNotifications: FieldValue.increment(1),
        updatedAt: now,
      });
      written += 1;
    }

    if (written > 0) await batch.commit();

    /* ფოსტა პასუხის შემდეგ იგზავნება (`after`), რომ გადახდის ან შენახვის
       მოთხოვნა უცხო სერვისს არ დაელოდოს. ჩაწერა უკვე დასრულებულია, ანუ
       წერილის ჩავარდნა მხოლოდ წერილს კარგავს.

       ყველა ტიპი მიდის ფოსტითაც და არა მხოლოდ ნაწილი. ორი მიზეზი: ტექსტი
       ერთია და არჩევანი ნიშნავდა მეორე ცხრილს, რომელიც დროთა განმავლობაში
       მოვლენების სიას ჩამორჩება, ხოლო დღევანდელი მოცულობა ისეთია, რომ
       „ზედმეტი წერილი" პრობლემა არ არის. თუ ოდესმე გახდა, გაფილტვრის
       ადგილი სწორედ აქაა და არა გამომძახებლებში. */
    const posts = entries
      .map((entry) => ({
        /* პირდაპირ მითითებული მისამართი ჯობია ანგარიშისას: შეკვეთაში
           ჩაწერილი ფოსტა სწორედ ის არის, რომელსაც ამ შესყიდვაზე ელოდება. */
        to: entry.email?.trim() || emails.get(entry.uid) || "",
        subject: entry.title,
        body: entry.body,
        href: entry.href,
        lines: entry.lines,
      }))
      .filter((post) => post.to.length > 0);

    /* ტელეფონის შეტყობინება იმავე ადგილიდან და იმავე ტექსტით.

       მესამე არხი, რომელიც ფოსტას არ ცვლის, არამედ ავსებს: ფოსტას
       ადამიანი დღეში ერთხელ თუ ხსნის, ტელეფონის შეტყობინებას კი მაშინვე
       ხედავს. ვენდორისთვის სწორედ ეს განსხვავებაა მნიშვნელოვანი.

       მიდის მხოლოდ იმას, ვინც ნებართვა თავად დართო: გამოწერის გარეშე
       სია ცარიელია და აქ არაფერი ხდება. ჩვენი მხრიდან არჩევანი არ არის
       და არც უნდა იყოს, თორემ არხების ცხრილი ორად გაიყოფა. */
    const pushable = written > 0 ? entries.filter((entry) => known.has(entry.uid)) : [];

    if (posts.length > 0 || pushable.length > 0) {
      const send = async () => {
        await Promise.allSettled([
          ...posts.map((post) => sendEmail(post)),
          ...pushable.map((entry) => pushTo(entry)),
        ]);
      };
      try {
        after(send);
      } catch {
        /* `after` მოთხოვნის კონტექსტს მოითხოვს. სკრიპტიდან ან სხვა
           არასაბრაუზერო გამოძახებიდან ის არ არსებობს, მაშინ უბრალოდ ველოდებით. */
        await send();
      }
    }
  } catch (error) {
    console.error("notify failed", error);
  }
}

/**
 * ერთი მიმღების ყველა მოწყობილობა.
 *
 * ცალკე ფუნქციაა, რომ `notify()` არ გაიბეროს, და გამოწერების წაკითხვა
 * `after()`-ის შიგნით ხდება: ეს დამატებითი მოთხოვნაა Firestore-ზე და
 * გადახდის ან შენახვის პასუხს არ უნდა აყოვნებდეს.
 *
 * მკვდარი ჩანაწერი იქვე იშლება. სხვა შესაძლებლობა არ არსებობს: გამოწერის
 * გაუქმებაზე ჩვენ არავინ გვატყობინებს, ვიგებთ მხოლოდ იმ წამს, როცა
 * გაგზავნა 410-ით ბრუნდება.
 */
async function pushTo(entry: NotifyEntry): Promise<void> {
  if (!pushEnabled()) return;

  const subscriptions = await getPushSubscriptions(entry.uid);
  if (subscriptions.length === 0) return;

  const payload = {
    title: entry.title,
    body: entry.body,
    href: entry.href,
    /* ერთი ტიპის შეტყობინება ერთმანეთს ანაცვლებს: სამი „ახალი შეკვეთა"
       ერთმანეთის ქვეშ ეკრანს ავსებს და ვენდორს პანელში მაინც სია
       ხვდება. */
    tag: entry.type,
  };

  const results = await Promise.all(
    subscriptions.map(async (subscription) => ({
      id: subscription.id,
      result: await sendPush(subscription, payload),
    }))
  );

  for (const { id, result } of results) {
    if (result === "gone") await dropPushSubscription(entry.uid, id);
  }
}

/**
 * ადმინების uid-ები.
 *
 * ცალკე მოთხოვნა და არა დაკეშილი სია: ადმინისთვის განკუთვნილი მოვლენები
 * იშვიათია (ვენდორის განაცხადი, დაბრუნების მოთხოვნა), ანუ ეს წაკითხვა დღეში
 * რამდენჯერმე ხდება და არა ყოველ გვერდზე. ჭერი იმისთვისაა, რომ როლის
 * შემთხვევითი მინიჭება მასობრივ ჩაწერად არ იქცეს.
 */
export async function adminUids(max = 5): Promise<string[]> {
  try {
    const snap = await adminDb
      .collection(COLLECTIONS.users)
      .where("role", "==", "superadmin" satisfies User["role"])
      .limit(max)
      .get();
    return snap.docs.map((doc) => doc.id);
  } catch (error) {
    console.error("adminUids failed", error);
    return [];
  }
}
