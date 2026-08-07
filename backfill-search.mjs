/**
 * ერთჯერადი შევსება: `searchTokens` არსებულ პროდუქტებზე.
 *
 * რატომ არის საჭირო: Firestore `array-contains` მოთხოვნაში **არ აბრუნებს**
 * დოკუმენტს, რომელსაც ეს ველი ფიზიკურად არ აქვს. ანუ ველის დამატებამდე
 * შექმნილი პროდუქტი ძებნაში საერთოდ არ გამოჩნდებოდა, თუმცა კატალოგში დევს.
 *
 * წესი ერთია და `src/lib/search-tokens.mjs`-იდან მოდის, ანუ ზუსტად იგივე,
 * რასაც ვენდორის ფორმა წერს.
 *
 * უსაფრთხოა და გამეორებადი: ჩაწერა მხოლოდ იმ პროდუქტებზე ხდება, სადაც
 * თეგები აკლია ან შეიცვალა.
 *
 *   node --env-file=.env.local backfill-search.mjs         # მხოლოდ ჩვენება
 *   node --env-file=.env.local backfill-search.mjs apply   # ჩაწერა
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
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
const apply = process.argv[2] === "apply";

const categories = new Map(
  (await db.collection("categories").get()).docs.map((d) => [d.id, d.data().name])
);

const snap = await db.collection("products").get();
console.log(`პროდუქტი სულ: ${snap.size}`);

const changes = [];
let missing = 0;

for (const doc of snap.docs) {
  const data = doc.data();
  const tokens = buildSearchTokens({
    name: data.name,
    brand: data.brand,
    tags: data.tags,
    categoryName: categories.get(data.categoryId),
  });

  const before = data.searchTokens;
  if (!before) missing += 1;

  const same =
    Array.isArray(before) &&
    before.length === tokens.length &&
    before.every((token, index) => token === tokens[index]);

  if (!same) changes.push({ ref: doc.ref, name: data.name, tokens });
}

console.log(`შესაცვლელი: ${changes.length} (თეგები საერთოდ არ ჰქონდა: ${missing})`);

for (const change of changes.slice(0, 10)) {
  console.log(
    `  ${change.name.slice(0, 40)}  →  ${change.tokens.length} თეგი: ` +
      `${change.tokens.slice(0, 6).join(", ")}...`
  );
}
if (changes.length > 10) console.log(`  ... და კიდევ ${changes.length - 10}`);

if (!apply) {
  console.log("\nეს იყო მხოლოდ ჩვენება. ჩასაწერად: `... backfill-search.mjs apply`");
  process.exit(0);
}

// ერთ batch-ში 500 ჩაწერის ჭერია
for (let index = 0; index < changes.length; index += 400) {
  const batch = db.batch();
  for (const change of changes.slice(index, index + 400)) {
    batch.update(change.ref, { searchTokens: change.tokens });
  }
  await batch.commit();
}

console.log(`\nჩაიწერა: ${changes.length} პროდუქტი`);
