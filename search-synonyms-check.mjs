/**
 * დროებითი შემმოწმებელი: სინონიმები ძებნაში.
 *
 * სამი ნაწილი.
 *
 * 1. თავად რუკის სისუფთავე: დუბლიკატი სიტყვა ორ ჯგუფში, ერთსიტყვიანობა,
 *    ზედმეტად მოკლე სიტყვები. ეს შეცდომები ჩუმია: მეორე ჯგუფი უბრალოდ
 *    დაიკარგება და ვერავინ შეამჩნევს, სანამ მშობელი არ იჩივლებს.
 *
 * 2. ლოგიკა ბაზის გარეშე: ორივე მიმართულება მუშაობს თუ არა და ბრუნებასთან
 *    ერთად მუშაობს თუ არა („კოლიასკები" უნდა პოულობდეს ეტლს).
 *
 * 3. რეალური მოთხოვნა ბაზაზე, ზუსტად იმ ფორმით, რა ფორმითაც `buildQuery`
 *    აგზავნის. არაფერს წერს, მხოლოდ კითხულობს.
 *
 *   node search-synonyms-check.mjs                              # ლოგიკა
 *   node --env-file=.env.local search-synonyms-check.mjs live   # ბაზაზეც
 */

import {
  buildSearchTokens,
  MAX_TOKEN,
  MIN_TOKEN,
  queryTerms,
  searchCandidates,
  synonymsOf,
  termMatches,
} from "./src/lib/search-tokens.mjs";
import { SYNONYM_GROUPS } from "./src/lib/search-synonyms.mjs";

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    passed += 1;
  } else {
    failed += 1;
    console.error(`  ჩავარდა: ${label}`);
  }
}

/* ==========================================================================
   1. რუკის სისუფთავე
   ========================================================================== */

console.log("--- რუკა ---");

const seen = new Map();
for (const group of SYNONYM_GROUPS) {
  check(`ჯგუფში ერთზე მეტი სიტყვაა: ${group.join(", ")}`, group.length >= 2);

  for (const word of group) {
    check(`„${word}" ერთსიტყვიანია`, !/\s/.test(word));
    check(`„${word}" პატარა ასოებითაა`, word === word.toLowerCase());
    check(`„${word}" საკმარისად გრძელია`, word.length >= MIN_TOKEN);
    check(
      `„${word}" ჭერს არ სცდება (${MAX_TOKEN})`,
      word.length <= MAX_TOKEN
    );

    /* ყველაზე მნიშვნელოვანი შემოწმება: ერთი სიტყვა ორ ჯგუფში ნიშნავს, რომ
       მეორე ჯგუფი ჩუმად იკარგება, რადგან რუკა პირველს იმახსოვრებს. */
    const already = seen.get(word);
    check(
      `„${word}" მხოლოდ ერთ ჯგუფშია${already ? ` (მეორედ: ${group.join(", ")})` : ""}`,
      !already
    );
    seen.set(word, group);
  }
}

console.log(`  ჯგუფი: ${SYNONYM_GROUPS.length}, სიტყვა: ${seen.size}`);

/* ==========================================================================
   2. ლოგიკა
   ========================================================================== */

console.log("--- ორივე მიმართულება ---");

/** სატესტო კატალოგი: თითო სინონიმზე თითო პროდუქტი, სახელში მხოლოდ ის სიტყვა */
const products = [];
for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    products.push({
      name: word,
      tokens: buildSearchTokens({ name: word, brand: "", tags: [] }),
    });
  }
}

/** იმავე წესით, რითიც `getCatalogPage` ითვლის */
function find(term) {
  const candidates = searchCandidates(term);
  if (!candidates) return [];

  const terms = queryTerms(term);
  return products.filter(
    (product) =>
      candidates.some((token) => product.tokens.includes(token)) &&
      terms.every((item) => termMatches(product.tokens, item))
  );
}

for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    const found = find(word).map((product) => product.name);

    // ყოველი სინონიმი ყოველ სინონიმს უნდა პოულობდეს
    for (const other of group) {
      check(`„${word}" პოულობს „${other}"-ს`, found.includes(other));
    }
  }
}

console.log("--- სინონიმი მოხრილი ფორმითაც ---");

/* ბრუნება და სინონიმი ერთად უნდა მუშაობდეს: მშობელი აკრეფს „კოლიასკებს"
   და არა „კოლიასკას". */
const INFLECTED = [
  ["კოლიასკები", "ეტლი"],
  ["კოლიასკას", "ეტლი"],
  ["კროსოვკები", "ბოტასი"],
  ["პამპერსები", "საფენი"],
  ["ფუტბოლკები", "მაისური"],
  ["სოსკას", "საწოვარა"],
  ["ეტლები", "კოლიასკა"],
  ["ბოტასები", "კროსოვკა"],
];

for (const [typed, expected] of INFLECTED) {
  const found = find(typed).map((product) => product.name);
  check(`„${typed}" პოულობს „${expected}"-ს (ნაპოვნი: ${found.join(", ") || "არაფერი"})`, found.includes(expected));
}

console.log("--- სინონიმი ძებნას ზედმეტად არ აფართოებს ---");

/* სიტყვა, რომელიც რუკაში არ არის, ჯგუფს არ უნდა იღებდეს */
for (const word of ["კაბა", "წიგნი", "პაზლი"]) {
  check(`„${word}" სინონიმის გარეშეა`, synonymsOf(word).length === 0);
}

/* და უცხო სიტყვა არაფერს არ უნდა პოულობდეს */
check(`„ხახვი" არაფერს პოულობს`, find("ხახვი").length === 0);

console.log(`\nლოგიკა: ${passed} გავიდა, ${failed} ჩავარდა`);

/* ==========================================================================
   3. ბაზა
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
  if (!candidates) return { hits: [], sent: 0 };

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
    .map((doc) => doc.data().name);

  return { hits, sent: candidates.length };
}

console.log("\n--- ბაზა ---");

/* სატესტო კატალოგში „ეტლი" და „ბოტასი" მართლა არის, „კოლიასკა" და
   „კროსოვკა" კი არა. ანუ ეს ზუსტად ის შემთხვევაა, რომელზეც ვმუშაობთ:
   მშობელი ერთს აკრეფს, კატალოგში კი მეორე წერია. */
const LIVE = [
  "ეტლი",
  "კოლიასკა",
  "კალიასკა",
  "კოლიასკები",
  "ბოტასი",
  "კროსოვკა",
  "ლეგო",
  "lego",
];

const counts = new Map();
for (const term of LIVE) {
  const { hits, sent } = await search(term);
  counts.set(term, hits.length);
  console.log(
    `  „${term}": ${hits.length} შედეგი, ${sent} ფორმა გაიგზავნა` +
      (hits.length > 0 ? ` (მაგ. ${hits[0]})` : "")
  );
}

check(
  `„კოლიასკა" პოულობს იმდენს, რამდენსაც „ეტლი" (${counts.get("კოლიასკა")} და ${counts.get("ეტლი")})`,
  counts.get("კოლიასკა") === counts.get("ეტლი") && counts.get("ეტლი") > 0
);
check(
  `„კოლიასკები" მოხრილიც მუშაობს (${counts.get("კოლიასკები")})`,
  counts.get("კოლიასკები") === counts.get("ეტლი")
);
/* დაწერილობის მეორე ვარიანტი. ხელით ტესტირებაზე სწორედ ეს აბრუნებდა ნულს:
   „კოლიასკა" რუკაში იყო, „კალიასკა" კი არა, თუმცა ცოცხლად მეორე უფრო ხშირია. */
check(
  `„კალიასკა" დაწერილობაც პოულობს (${counts.get("კალიასკა")})`,
  counts.get("კალიასკა") === counts.get("ეტლი")
);
check(
  `„კროსოვკა" პოულობს იმდენს, რამდენსაც „ბოტასი" (${counts.get("კროსოვკა")} და ${counts.get("ბოტასი")})`,
  counts.get("კროსოვკა") === counts.get("ბოტასი") && counts.get("ბოტასი") > 0
);
check(
  `„ლეგო" ქართულად პოულობს იმდენს, რამდენსაც „lego" (${counts.get("ლეგო")} და ${counts.get("lego")})`,
  counts.get("ლეგო") === counts.get("lego") && counts.get("lego") > 0
);

console.log(`\nსულ წაკითხული დოკუმენტი: ${reads}`);
console.log(`ჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exit(failed === 0 ? 0 : 1);
