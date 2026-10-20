import "server-only";

import { after } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isTestContent, sendEmail } from "@/lib/server/email";
import { pushEnabled, sendPush } from "@/lib/server/push";
import {
  dropPushSubscription,
  getPushSubscriptions,
} from "@/lib/server/push-store";
import { sendSms, smsEnabled } from "@/lib/server/sms";
import { smsText } from "@/lib/sms/events.mjs";
import type { NotificationType, User, Vendor } from "@/types";

/**
 * რომელი მოვლენა იმსახურებს SMS-ს და რა სჭირდება მის ტექსტს.
 *
 * ცალკე სახელები და არა `NotificationType`-ის ქვესიმრავლე, რადგან ერთი ტიპი
 * ორ სხვადასხვა ადამიანს ორ სხვადასხვა ამბავს ეუბნება: `order.paid`
 * მყიდველისთვის ქვითარია, ვენდორისთვის კი ახალი შეკვეთა. ტიპით გარჩევა
 * `href`-ის კითხვას მოითხოვდა, ანუ არხის არჩევანი ბმულის ტექსტზე
 * დაეკიდებოდა და პირველივე რედაქტირებაზე ჩუმად გაფუჭდებოდა.
 *
 * გაერთიანება დისკრიმინირებულია და არა ბრტყელი ობიექტი არჩევითი ველებით:
 * ჯავშანს შეკვეთის ნომერი არ აქვს, შეკვეთას კი საკონტაქტო ნომერი, და
 * ბრტყელ ფორმაში ორივეს გამორჩენა ბილდისთვის კანონიერი იქნებოდა. ტექსტი
 * მაშინ ჩუმად `null` გამოვიდოდა, ანუ SMS უბრალოდ აღარ გავიდოდა.
 *
 * თავად ტექსტები `src/lib/sms/events.mjs`-შია.
 */
export type SmsPayload =
  | { event: "vendor_new_order"; orderId: string }
  /* `link` შეკვეთის პირადი ბმულის კოდია (`lib/order-link.ts`). არჩევითია:
     მის გარეშე ტექსტი ძველ ფორმაზე რჩება, ანუ ბმულის ჩავარდნა SMS-ს არ
     აჩერებს. */
  | { event: "order_created"; orderId: string; link?: string | null }
  /* გაგზავნასაც და გაუქმებასაც მაღაზიის სახელი სჭირდება ერთი და იმავე
     მიზეზით: ერთი შეკვეთა მაღაზიებზე იყოფა და ორივე მოვლენა თითო მაღაზიაზე
     ცალკე ხდება. `shop` არჩევითია განზრახ: წაშლილ ვენდორზე ტექსტი ძველ
     ფორმას უბრუნდება და შეტყობინება არ იკარგება. გაუქმებას ბმული არ
     აქვს: ის ტექსტი ისედაც 64 სიმბოლოა და ბმული მას ორ SMS-ად გაყოფდა. */
  | { event: "order_shipped"; orderId: string; shop?: string; link?: string | null }
  | { event: "order_cancelled"; orderId: string; shop?: string }
  /* დაბრუნების დასრულება და მოთხოვნაზე უარი მყიდველს ფოსტის გარეშეც
     უნდა მიუვიდეს: ფოსტა შეკვეთისას არასავალდებულოა. უარს ბმული აქვს,
     რადგან მიზეზი მხოლოდ შეკვეთის გვერდზე ეტევა. */
  | { event: "return_refunded"; orderId: string; shop?: string }
  | { event: "request_rejected"; orderId: string; shop?: string; link?: string | null }
  /* `contact` მშობლის ნომერია, ანუ ტექსტის შიგთავსი, და არა მიმღების
     ნომერი: მიმღები `entry.phone`-შია. ორი სხვადასხვა ნომერია ერთ
     შეტყობინებაში და სწორედ ამიტომ ჰქვიათ სხვადასხვა სახელი. */
  | { event: "booking_created"; contact: string; service?: string };

export interface NotifyEntry {
  /** ვის მიდის */
  uid: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string;
  /** წერილში ბმულის ტექსტი. ნაგულისხმევია „გახსენით საიტზე". */
  linkLabel?: string;
  /**
   * ფოსტა პირდაპირ, ანგარიშის გვერდის ავლით.
   *
   * სტუმრად ყიდვისას `users/{uid}` არ არსებობს, ანუ მისამართი ვერსაიდან
   * წაიკითხება. შეკვეთაში კი წერია, თუ მყიდველმა ჩაწერა: ველი არჩევითია,
   * რადგან ბევრ მშობელს ფოსტა არ აქვს. ცარიელზე წერილი უბრალოდ არ მიდის,
   * და შეკვეთამდე გზას SMS-ის ბმული ატარებს.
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
  /**
   * ტელეფონი პირდაპირ, ანგარიშის გვერდის ავლით.
   *
   * იგივე მიზეზი, რაც `email`-ს აქვს, ოღონდ უფრო მკვეთრი: სტუმრად მყიდველს
   * `users/{uid}` დოკუმენტი არ აქვს, ანუ ნომერი ვერსაიდან წაიკითხება, თუმცა
   * გადახდის ფორმაში ის სავალდებულოდ წერია. ამის გარეშე SMS სწორედ იმ
   * ადამიანს ვერ მისწვდებოდა, რომელსაც ის ყველაზე მეტად სჭირდება.
   */
  phone?: string;
  /**
   * SMS-ის ტექსტის აღწერა, ან არაფერი.
   *
   * არყოფნა ნაგულისხმევია: **ყველა** ტიპი იგზავნება ფოსტით, რადგან წერილი
   * უფასოა, SMS კი ფასიანია და ქართული ტექსტი უნიკოდია, ანუ ერთი
   * შეტყობინება 70 სიმბოლოა. ამიტომ აქ ქვესიმრავლეა.
   *
   * არჩევანს გამომძახებელი აკეთებს და არა `notify()`, ორი მიზეზით: მხოლოდ
   * მან იცის, შეკვეთის რომელი მხარეა მიმღები, და ტექსტს შეკვეთის ნომერი
   * სჭირდება, რომელიც შეტყობინების ველებში არსად წერია. თავად გაგზავნა კი
   * მთლიანად აქ ხდება, ანუ არხების ცხრილი ისევ ერთ ადგილას რჩება.
   *
   * რომელ ველებს ითხოვს რომელი მოვლენა, `SmsPayload`-ში წერია.
   */
  sms?: SmsPayload;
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

    /* ფოსტის მისამართები და ნომრები იმავე წაკითხვიდან: მიმღების დოკუმენტი
       ისედაც ხელთაა, ანუ დამატებითი არხი არც ერთ წაკითხვას არ ღირს. */
    const emails = new Map<string, string>();
    const phones = new Map<string, string>();
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const user = snap.data() as User;
      const email = user.email?.trim();
      if (email) emails.set(snap.id, email);
      const phone = user.phone?.trim();
      if (phone) phones.set(snap.id, phone);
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
        linkLabel: entry.linkLabel,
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

    /* SMS მეოთხე არხია და ერთადერთი ფასიანი. ამიტომ ის ქვესიმრავლეზე
       მიდის: მხოლოდ იმ სამ მოვლენაზე, სადაც მიმღები პასუხს დღეს ელოდება.
       არჩევანი `entry.sms`-შია და გაგზავნა აქ, ანუ არხების ცხრილი ისევ
       ერთ ფუნქციაშია.

       `known`-ით არ იფილტრება და ეს განზრახაა, ზუსტად ისე, როგორც ფოსტა:
       სტუმრად მყიდველს `users/{uid}` არ აქვს, ნომერი კი შეკვეთაში წერია,
       და სწორედ ის არის ადამიანი, ვისთვისაც SMS ერთადერთი კვალია. */
    const smsable = smsEnabled() ? entries.filter((entry) => entry.sms) : [];

    if (posts.length > 0 || pushable.length > 0 || smsable.length > 0) {
      const send = async () => {
        await Promise.allSettled([
          ...posts.map((post) => sendEmail(post)),
          ...pushable.map((entry) => pushTo(entry)),
          smsTo(smsable, phones),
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
  /* სატესტო მონაცემი ნამდვილ ტელეფონზე არ უნდა ჩნდებოდეს, იმავე წესით,
     რითიც მეილი (`isTestContent`). შიდა შეტყობინება კი იწერება: მას
     სასუფთავებელი შლის, push-ს კი ვეღარავინ დააბრუნებს. */
  if (isTestContent({ subject: entry.title, body: entry.body, lines: entry.lines })) return;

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
 * SMS: ვისზე და რა ტექსტით.
 *
 * ნომერი სამი წყაროდან მოდის, ამ რიგით.
 *
 * 1. `entry.phone`, თუ გამომძახებელმა პირდაპირ მიაწოდა. შეკვეთაში ჩაწერილი
 *    ნომერი სწორედ ის არის, რომელსაც ამ შესყიდვაზე ელოდება, და სტუმრისთვის
 *    ის ერთადერთია.
 * 2. `users/{uid}.phone`, რომელიც `notify()`-ს ისედაც წაკითხული აქვს.
 * 3. `vendors/{uid}.contacts.phone`.
 *
 * მესამე საფეხური ცალკე წაკითხვაა და მისი არსებობა ვენდორზეა: მაღაზიის
 * ნომერი განაცხადში იწერება და პროფილში იხსნება, `users/{uid}`-ზე კი
 * არასდროს ხვდება. მის გარეშე „ახალი შეკვეთა" ვენდორს ვერასდროს მისწვდებოდა,
 * ანუ სწორედ ის მიმღები დარჩებოდა უცნობი, ვისთვისაც ეს არხი შემოვიდა.
 *
 * ხარჯი მცირეა და შემოსაზღვრული: წაკითხვა ხდება მხოლოდ SMS-ის ღირსეულ
 * მოვლენაზე (დღეში შეკვეთების რაოდენობა და არა გვერდის ნახვების),
 * მხოლოდ მაშინ, როცა ნომერი პირველ ორ წყაროში არ იყო, და `after()`-ის
 * შიგნით, ანუ გადახდის პასუხს ის არ აყოვნებს.
 */
async function smsTo(
  entries: NotifyEntry[],
  phones: Map<string, string>
): Promise<void> {
  if (entries.length === 0) return;

  const wanted = entries
    .map((entry) => ({ entry, text: smsText(entry.sms) }))
    .filter(
      (row): row is { entry: NotifyEntry; text: string } => Boolean(row.text)
    );
  if (wanted.length === 0) return;

  const missing = [
    ...new Set(
      wanted
        .filter(
          ({ entry }) => !(entry.phone?.trim() || phones.get(entry.uid))
        )
        .map(({ entry }) => entry.uid)
    ),
  ];

  const shops = new Map<string, string>();
  if (missing.length > 0) {
    const snaps = await adminDb.getAll(
      ...missing.map((uid) => adminDb.collection(COLLECTIONS.vendors).doc(uid))
    );
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const phone = (snap.data() as Vendor).contacts?.phone?.trim();
      if (phone) shops.set(snap.id, phone);
    }
  }

  await Promise.allSettled(
    wanted
      .map(({ entry, text }) => ({
        to:
          entry.phone?.trim() ||
          phones.get(entry.uid) ||
          shops.get(entry.uid) ||
          "",
        text,
      }))
      .filter((message) => message.to.length > 0)
      .map((message) => sendSms(message))
  );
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
