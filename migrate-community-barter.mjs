/**
 * ბარტერის განცხადებების გადაყვანა „ვჩუქნი"-ში.
 *
 * ერთჯერადი მიგრაცია, 2026 წლის სექტემბერი. `barter` ტიპი დამკვეთის
 * გადაწყვეტილებით ამოღებულია (იხ. `CommunityKind` კომენტარი), კოდი მას
 * აღარსად ხატავს და აღარსად ამოწმებს. ბაზაში დარჩენილი ჩანაწერი კი
 * ისეთივე რეალურია, როგორც იყო: მისი ტიპი აღარცერთ სიაშია, ანუ ჭდე
 * ცარიელი დარჩება, `getTakenCount` მას აღარ დათვლის, ხოლო `wants`
 * ობოლი ველია, რომელსაც უკვე არაფერი კითხულობს.
 *
 * რას აკეთებს თითოეულზე:
 *   kind         → "giveaway"
 *   wants        → იშლება
 *   searchTokens → თავიდან ითვლება, „სანაცვლოს" სიტყვების გარეშე
 *
 * `searchTokens` სწორედ იმიტომ გადაითვლება და არა უბრალოდ რჩება, რომ
 * ძველ თეგებში იმ ნივთის სახელი წერია, რომელსაც ავტორი **ეძებდა**.
 * გაჩუქებად ქცეულ განცხადებაზე ეს ტყუილია: მშობელი „ველოსიპედს" მოძებნის
 * და ეტლს მიიღებს.
 *
 * რას **არ** ეხება. `updatedAt` არ იწერება: ის ავტორის ბოლო რედაქტირებას
 * ნიშნავს და მიგრაცია რედაქტირება არ არის. `bumpedAt` და `expiresAt`
 * ხელუხლებელია, თორემ ვადა თავიდან დაიწყებოდა და ღამის სვეპი დღეს
 * დასახურავს კიდევ ერთი თვით გააცოცხლებდა. `status` და `isHidden`
 * იგივე რჩება: დამალული დამალული უნდა დარჩეს.
 *
 * გაშვება:
 *   node --env-file=.env.local migrate-community-barter.mjs --dry
 *   node --env-file=.env.local migrate-community-barter.mjs
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { buildSearchTokens } from "./src/lib/search-tokens.mjs";

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const db = getFirestore();
const dry = process.argv.includes("--dry");

const snap = await db
  .collection("communityPosts")
  .where("kind", "==", "barter")
  .get();

console.log(`${snap.size} ბარტერის განცხადება${dry ? " (მშრალი გაშვება)" : ""}\n`);

if (snap.empty) {
  console.log("გადასაყვანი არაფერია.");
  process.exit(0);
}

/* ჩაწერა batch-ით: ასეული განცხადება ასეულ ცალკე მოთხოვნას არ ღირს.
   ლიმიტი 500-ია, ანუ დაფის დღევანდელი ზომა ერთ batch-ში თავისუფლად ჯდება,
   მაგრამ ეს მაინც ითვლება, თორემ სკრიპტი ერთ დღეს ჩუმად ჩავარდებოდა. */
let batch = db.batch();
let pending = 0;
let moved = 0;

for (const doc of snap.docs) {
  const post = doc.data();
  const title = String(post.title ?? "").trim();
  const categoryName = String(post.categoryName ?? "");

  const tokens = buildSearchTokens({ name: title, categoryName });

  console.log(
    `  ${doc.id}  „${title}"${post.wants ? `  (სანაცვლოდ: ${post.wants})` : ""}`
  );

  if (dry) {
    moved += 1;
    continue;
  }

  batch.update(doc.ref, {
    kind: "giveaway",
    wants: FieldValue.delete(),
    searchTokens: tokens,
  });

  pending += 1;
  moved += 1;

  if (pending === 400) {
    await batch.commit();
    batch = db.batch();
    pending = 0;
  }
}

if (!dry && pending > 0) await batch.commit();

console.log(
  `\n${moved} განცხადება ${dry ? "გადავიდოდა" : "გადავიდა"} „ვჩუქნი"-ში.`
);

/* ქეში ცალკე უნდა ჩამოვარდეს: დაფის სია `cached()`-ში ზის და ბაზაში
   პირდაპირი ჩაწერა მას ვერ ეტყობა. `refreshCommunity()` სერვერის კოდშია
   და აქედან ვერ გამოიძახება, ამიტომ ეს გაფრთხილებაა და არა მოქმედება. */
if (!dry) {
  console.log(
    "\nდაფის ქეში ხუთ წუთში თავისით განახლდება, ან გადატვირთეთ აპლიკაცია."
  );
}
