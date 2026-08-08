/**
 * დროებითი შემმოწმებელი: ბრუნება ძებნაში.
 *
 * ორი ნაწილი.
 *
 * 1. ლოგიკა ბაზის გარეშე. სატესტო კატალოგის ყველა სახელზე იწერება იგივე
 *    თეგები, რასაც ვენდორის ფორმა წერს, და მოწმდება, რომ მოხრილი ფორმა
 *    იმავე პროდუქტს პოულობს, რასაც სახელობითი. ეს ნაწილი უფასოა.
 *
 * 2. რეალური მოთხოვნა ბაზაზე. იგივე წყვილები მიდის Firestore-ზე ზუსტად ისე,
 *    როგორც `getCatalogPage` აგზავნის, და ითვლება, რამდენი დოკუმენტი წაიკითხა.
 *    არაფერს წერს და არაფერს შლის, მხოლოდ კითხულობს.
 *
 *   node search-inflection-check.mjs                    # მხოლოდ ლოგიკა
 *   node --env-file=.env.local search-inflection-check.mjs live   # ბაზაზეც
 */

import {
  buildSearchTokens,
  normalizeSearchText,
  queryTerms,
  searchCandidates,
  stemWord,
  termMatches,
} from "./src/lib/search-tokens.mjs";
import { CATALOG } from "./seed-data.mjs";

let failed = 0;
let passed = 0;

function check(label, condition) {
  if (condition) {
    passed += 1;
  } else {
    failed += 1;
    console.error(`  ჩავარდა: ${label}`);
  }
}

/* ==========================================================================
   1. ლოგიკა
   ========================================================================== */

console.log("--- ღეროები ---");

/** [აკრეფილი, მოსალოდნელი ღერო] */
const STEMS = [
  ["ბოტასი", "ბოტას"],
  ["ბოტასები", "ბოტას"],
  ["ბოტასებს", "ბოტას"],
  ["ბოტასებში", "ბოტას"],
  ["ბოტასებისთვის", "ბოტას"],
  ["კაბა", "კაბ"],
  ["კაბები", "კაბ"],
  ["კაბებს", "კაბ"],
  ["კაბის", "კაბ"],
  ["ეტლი", "ეტლ"],
  ["ეტლები", "ეტლ"],
  ["ჩანთა", "ჩანთ"],
  ["ჩანთები", "ჩანთ"],
  ["წიგნი", "წიგნ"],
  ["წიგნები", "წიგნ"],
  ["ველოსიპედები", "ველოსიპედ"],
  ["საწოლები", "საწოლ"],
  // ღერო სამ ასოზე მოკლე რჩებოდა: მოჭრა უქმდება
  ["ები", "ები"],
  ["ზომა", "ზომა"],
  // ლათინური ბრენდი ხელუხლებელი უნდა დარჩეს
  ["adidas", "adidas"],
  ["lego", "lego"],
];

for (const [word, expected] of STEMS) {
  const actual = stemWord(word);
  check(`${word} → ${expected}, მივიღეთ ${actual}`, actual === expected);
}

console.log("--- სატესტო კატალოგი: მოხრილი ფორმა იმავეს პოულობს ---");

/* კატალოგის ყველა სახელი, თეგებით, ისე როგორც ბაზაში წერია */
const products = [];
for (const [categoryName, spec] of Object.entries(CATALOG)) {
  for (const name of spec.names) {
    for (const brand of spec.brands) {
      products.push({
        name,
        tokens: buildSearchTokens({ name, brand, categoryName, tags: [] }),
      });
    }
  }
}
console.log(`  სახელი და ბრენდი კომბინაციით: ${products.length}`);

/** იმავე წესით, რითიც `getCatalogPage` ითვლის */
function find(term) {
  const candidates = searchCandidates(term);
  if (!candidates) return null;

  const terms = queryTerms(term);
  return products.filter(
    (product) =>
      candidates.some((token) => product.tokens.includes(token)) &&
      terms.every((item) => termMatches(product.tokens, item))
  );
}

/**
 * [სახელობითი, მოხრილი ფორმები]
 *
 * მოლოდინი განზრახ არ არის „მოხრილი ფორმა იმდენივეს პოულობს, რამდენსაც
 * სახელობითი". ღეროს სიგრძე ფორმაზეა დამოკიდებული: „კაბა" ღეროდ „კაბ"-ს
 * იძლევა და „თოჯინა კაბითაც" ხვდება, „კაბას" კი „კაბა"-ს და მხოლოდ კაბებს.
 * ეს სწორია და არა ხარვეზი.
 *
 * ნამდვილი მოთხოვნა უფრო ვიწროა: **ყოველი ფორმა უნდა პოულობდეს ყველა იმ
 * პროდუქტს, რომლის სახელშიც ეს სიტყვა დგას.** სწორედ ეს იყო გატეხილი.
 */
const PAIRS = [
  ["ბოტასი", ["ბოტასები", "ბოტასს", "ბოტასებს", "ბოტასებში"]],
  ["კაბა", ["კაბები", "კაბებს", "კაბას", "კაბის"]],
  ["ეტლი", ["ეტლები", "ეტლს", "ეტლისთვის"]],
  ["ჩანთა", ["ჩანთები", "ჩანთას", "ჩანთებს"]],
  ["წიგნი", ["წიგნები", "წიგნს"]],
  ["ველოსიპედი", ["ველოსიპედები", "ველოსიპედს"]],
  ["ქურთუკი", ["ქურთუკები", "ქურთუკს"]],
  ["ბოტინკი", ["ბოტინკები", "ბოტინკს"]],
  ["საწოლი", ["საწოლები", "საწოლს"]],
  ["სანდალი", ["სანდალები", "სანდალს"]],
  ["პაზლი", ["პაზლები", "პაზლს"]],
  ["ჩუსტი", ["ჩუსტები", "ჩუსტს"]],
];

/** პროდუქტები, რომელთა სახელშიც ეს სიტყვა მთელი დგას */
function namedWith(word) {
  return products.filter((product) =>
    normalizeSearchText(product.name).split(" ").includes(word)
  );
}

for (const [base, forms] of PAIRS) {
  const must = namedWith(base);
  check(`სატესტო კატალოგში „${base}" საერთოდ არსებობს`, must.length > 0);
  if (must.length === 0) continue;

  console.log(`  „${base}": სახელში ${must.length} ცალს აქვს`);

  for (const form of [base, ...forms]) {
    const found = new Set(find(form) ?? []);
    const missed = must.filter((product) => !found.has(product));
    check(
      `„${form}" პოულობს ${must.length}-ვეს (გამორჩა ${missed.length}, სულ ნაპოვნი ${found.size})`,
      missed.length === 0
    );
  }
}

console.log("--- ორსიტყვიანი და ბრენდი ---");

const TWO_WORDS = [
  ["სპორტული ბოტასი", "სპორტული ბოტასები"],
  ["ჯინსის შარვალი", "ჯინსის შარვლები"],
  ["რბილი დათვი", "რბილი დათვები"],
];

for (const [base, form] of TWO_WORDS) {
  const expected = find(base)?.length ?? 0;
  const actual = find(form)?.length ?? 0;
  check(`„${base}" (${expected}) ⊆ „${form}" (${actual})`, actual >= expected);
}

/* ბრენდი ლათინურად: ღერომ ხელი არ უნდა ახლოს */
for (const brand of ["adidas", "lego", "chicco", "reima"]) {
  const hits = find(brand)?.length ?? 0;
  check(`ბრენდი „${brand}" პოულობს (${hits})`, hits > 0);
}

/* კატეგორიის სახელი მთელი სიტყვით: ეს ქცევა არ უნდა დაიკარგოს */
for (const category of ["კონსტრუქტორები", "საფენები", "ეტლები"]) {
  const hits = find(category)?.length ?? 0;
  check(`კატეგორია „${category}" პოულობს (${hits})`, hits > 0);
}

/* მოკლე მოთხოვნა ისევ არ უნდა იგზავნებოდეს */
for (const short of ["სა", "ბ", "  ", "!!"]) {
  check(`„${short}" ბაზას არ აწუხებს`, searchCandidates(short) === null);
}

console.log(`\nლოგიკა: ${passed} გავიდა, ${failed} ჩავარდა`);

/* ==========================================================================
   2. ბაზა
   ========================================================================== */

if (process.argv[2] !== "live") {
  console.log("\nბაზაზე შემოწმება გამოტოვდა (დაამატე `live`).");
  process.exit(failed === 0 ? 0 : 1);
}

const { cert, getApps, initializeApp } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");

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
let reads = 0;

/** ზუსტად ის მოთხოვნა, რასაც `buildQuery` აგზავნის ძებნისას */
async function search(term) {
  const candidates = searchCandidates(term);
  if (!candidates) return { window: 0, hits: [] };

  const snap = await db
    .collection("products")
    .where("status", "==", "approved")
    .where("searchTokens", "array-contains-any", candidates)
    .orderBy("createdAt", "desc")
    .limit(400)
    .get();

  reads += snap.size;

  const terms = queryTerms(term);
  const hits = snap.docs
    .filter((doc) =>
      terms.every((item) => termMatches(doc.data().searchTokens ?? [], item))
    )
    .map((doc) => ({ id: doc.id, name: doc.data().name }));

  return { window: snap.size, hits };
}

console.log("\n--- ბაზა ---");

for (const [base, forms] of PAIRS) {
  const first = await search(base);

  /* რაც აუცილებლად უნდა მოიძებნოს: სახელში ეს სიტყვა მთელი დგას */
  const must = first.hits.filter((hit) =>
    normalizeSearchText(hit.name).split(" ").includes(base)
  );

  console.log(
    `  „${base}": ${first.hits.length} შედეგი (სახელში ${must.length}), ფანჯარა ${first.window}`
  );
  if (must.length === 0) continue;

  for (const form of forms) {
    const actual = await search(form);
    const found = new Set(actual.hits.map((hit) => hit.id));
    const missed = must.filter((hit) => !found.has(hit.id));
    console.log(
      `    „${form}": ${actual.hits.length} შედეგი, ფანჯარა ${actual.window}`
    );
    check(
      `ბაზა: „${form}" ვერ იპოვა ${missed.length} ცალი „${base}"-იდან`,
      missed.length === 0
    );
  }
}

console.log(`\nსულ წაკითხული დოკუმენტი: ${reads}`);
console.log(`ჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exit(failed === 0 ? 0 : 1);
