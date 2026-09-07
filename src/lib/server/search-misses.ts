import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { MIN_TOKEN, normalizeSearchText } from "@/lib/search-tokens.mjs";

/* ==========================================================================
   ძებნის ჩიხები: რა ეძებეს კატალოგში და ვერ იპოვეს.

   ეს არ არის ანალიტიკა და არც მომხმარებლის თვალთვალი. ეს არის იმ ერთადერთი
   კითხვის პასუხი, რომელიც ახალ მარკეტპლეისს ყველაზე მეტად სჭირდება: **რა
   აკლია კატალოგს.** ცარიელი შედეგი ერთადერთი მომენტია, როცა მშობელი
   პირდაპირ გვეუბნება, რას ეძებდა და ვერ იპოვა, და თუ ეს სიტყვა არსად
   ჩაიწერა, ის სამუდამოდ იკარგება.

   ჩანაწერში არც ვინ არის და არც საიდან: მხოლოდ სიტყვა და მისი სიხშირე.
   ეს განზრახაა, რომ კოლექცია პერსონალურ მონაცემად არ იქცეს.

   დოკუმენტის id თავად სიტყვაა და არა შემთხვევითი: ასე ერთი და იგივე ძებნა
   ერთსავე ჩანაწერში ჯდება მრიცხველით. სხვაგვარად კოლექციის ზომა ძებნების
   რაოდენობას მიჰყვებოდა და არა სიტყვების, ანუ ერთი ბოტი მას ერთ ღამეში
   გაბერავდა.

   რჩება ერთი ხვრელი და ის ცნობილია: ვინც კატალოგს შემთხვევითი სიტყვებით
   დაასკანერებს, ბევრ ცალკე ჩანაწერს დატოვებს. ამას სამი რამ ზღუდავს და
   არცერთი მათგანი სრული არ არის: ვალიდაცია (სიგრძე და სიტყვების რაოდენობა),
   ის, რომ ჩიხი მხოლოდ **ფილტრების გარეშე** ძებნაზე იწერება, და ღამის
   დასუფთავება. სრული დაცვა IP-ზე მიბმულ ლიმიტს მოითხოვდა, რაც ამ ეტაპზე
   პრობლემაზე ძვირია.
   ========================================================================== */

/** სიგრძის ჭერი. უფრო გრძელი „მოთხოვნა" ადამიანის ნაწერი აღარ არის */
const MAX_LENGTH = 40;

/** სიტყვების ჭერი. იმავე მიზეზით */
const MAX_WORDS = 4;

/** რამდენ ხანს ვინახავთ ჩანაწერს ბოლო ნახვიდან */
const KEEP_DAYS = 60;

/** ერთ ღამეში რამდენს ვშლით. ჭერი იმისთვის, რომ cron-ს ვადა არ გაუვიდეს */
const SWEEP_CAP = 300;

/**
 * დოკუმენტის id ძებნის ტექსტიდან, ან `null` თუ ტექსტი გამოსადეგი არაა.
 *
 * `normalizeSearchText` ასოებისა და ციფრების გარდა ყველაფერს ჰარად აქცევს,
 * ანუ აქამდე მოსული ტექსტი Firestore-ის id-სთვის უკვე უსაფრთხოა: არც
 * დახრილი ხაზი რჩება, არც წერტილი და არც ხაზგასმა. სწორედ ამიტომ შეიძლება
 * სიტყვების ხაზგასმით შეერთება ორაზროვნების გარეშე.
 */
function missId(term: string): string | null {
  const text = normalizeSearchText(term);
  if (text.length < MIN_TOKEN || text.length > MAX_LENGTH) return null;

  const words = text.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > MAX_WORDS) return null;

  return words.join("_");
}

/**
 * ჩიხის ჩაწერა.
 *
 * არასდროს აგდებს შეცდომას და ეს არსებითია: ეს არის ლოგი და არა ფუნქცია,
 * რომელსაც მშობელი ელოდება. მისი ჩავარდნა კატალოგის გვერდს ვერ დააგდებს.
 *
 * `merge` და `increment` ერთად: პირველად ჩანაწერი იქმნება ერთით, შემდეგ კი
 * იზრდება. `firstAt` განზრახ არ ინახება, რადგან `merge` მას ყოველ ჯერზე
 * გადაწერდა, ანუ ის ისედაც `lastAt` იქნებოდა და მხოლოდ ატყუებდა.
 */
export async function recordSearchMiss(term: string): Promise<void> {
  const id = missId(term);
  if (!id) return;

  try {
    await adminDb
      .collection(COLLECTIONS.searchMisses)
      .doc(id)
      .set(
        {
          term: normalizeSearchText(term),
          count: FieldValue.increment(1),
          lastAt: Date.now(),
        },
        { merge: true }
      );
  } catch (error) {
    console.error("recordSearchMiss failed", error);
  }
}

/**
 * ღამის დასუფთავება.
 *
 * ორმოცდაათი ძებნის შემდეგ ეს კოლექცია აღარ არის სია, არამედ არქივი, ხოლო
 * ორი თვის წინანდელი ჩიხი აღარაფერზე გვეუბნება: ან ნივთი უკვე დაემატა, ან
 * სიტყვა ერთჯერადი იყო. ვშლით სიხშირის მიუხედავად, სწორედ იმიტომ, რომ
 * მნიშვნელობა აქვს არა იმას, რამდენჯერ მოხდა ოდესღაც, არამედ იმას, ეძებენ
 * თუ არა დღეს.
 *
 * `lastAt`-ზე ერთი უტოლობა ერთ ველზეა, ანუ Firestore-ის ავტომატური ინდექსი
 * ჰყოფნის და ახალი კომპოზიციური ინდექსი არ სჭირდება.
 */
export async function sweepSearchMisses(): Promise<number> {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;

  const snap = await adminDb
    .collection(COLLECTIONS.searchMisses)
    .where("lastAt", "<", cutoff)
    .limit(SWEEP_CAP)
    .get();

  if (snap.empty) return 0;

  const batch = adminDb.batch();
  for (const doc of snap.docs) batch.delete(doc.ref);
  await batch.commit();

  return snap.size;
}
