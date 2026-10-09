/**
 * კატალოგის სამუშაო სკრიპტი.
 *
 *   node seed-catalog.mjs backfill   → ავსებს ფილტრაციის ველებს ძველ პროდუქტებში
 *   node seed-catalog.mjs photos     → იმახსოვრებს, რომელ კატეგორიას რომელი ფოტო აქვს
 *   node seed-catalog.mjs seed       → ქმნის სატესტო კატალოგს (მაღაზიები + პროდუქტები)
 *   node seed-catalog.mjs services   → ქმნის სატესტო სერვისებს და მათ მაღაზიებს
 *   node seed-catalog.mjs clean      → შლის მხოლოდ ამ სკრიპტით შექმნილს
 *   node seed-catalog.mjs reset      → გაშვების წინა გასუფთავება, ხელით
 *                                      შექმნილი სატესტო მონაცემის ჩათვლით
 *
 * `photos` იმიტომ არსებობს ცალკე, რომ Cloudinary-ს ფოტოები პროდუქტებზეა
 * მიბმული და `clean` მათ პროდუქტებთან ერთად წაშლიდა. რუკა `seed-photos.json`-ში
 * ინახება და გასუფთავებას გადაურჩება, ანუ ხელახლა თესვა ფოტოებს არ კარგავს.
 *
 * `backfill` აუცილებელია ერთხელ: `parentCategoryId`, `effectivePrice` და
 * `inStock` ველების გარეშე პროდუქტი ახალ ფილტრებში უბრალოდ არ გამოჩნდება.
 *
 * ყველა სატესტო ჩანაწერს აქვს ველი `seedTag`, ამიტომ წაშლა უსაფრთხოა
 * და რეალურ პროდუქტებსა და ვენდორებს არ ეხება.
 *
 * შიგთავსი (სახელები, ფასები, ასაკები, მაღაზიები) `seed-data.mjs`-შია.
 *
 * გენერაცია განზრახ დეტერმინისტულია: ერთი და იგივე თესლი ერთსა და იმავე
 * კატალოგს იძლევა. ფილტრების დაპროექტებისას ეს მნიშვნელოვანია, თორემ ყოველ
 * გაშვებაზე სხვა რიცხვები დაგხვდება და ვერ გაიგებ, ინტერფეისი შეიცვალა თუ
 * მონაცემი.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  AGES,
  CATALOG,
  SERVICES,
  SERVICE_VENDORS,
  VENDORS,
} from "./seed-data.mjs";
import { buildSearchTokens } from "./src/lib/search-tokens.mjs";
import { isProductOnSale } from "./src/lib/product-sale.mjs";

const SEED_TAG = "filter-demo";
/** კატეგორიის სახელი → Cloudinary-ს public ID. `clean` ამას არ ეხება. */
const PHOTO_FILE = "seed-photos.json";
/** სულ რამდენი პროდუქტი. კატეგორიებზე `weight`-ის პროპორციულად ნაწილდება. */
const TOTAL_PRODUCTS = 280;
/** დღეების რაოდენობა, რომელზეც შექმნის თარიღები იბნევა */
const SPREAD_DAYS = 120;

const env = {};
for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const match = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
  if (!match) continue;
  let value = match[2].trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  env[match[1]] = value;
}

initializeApp({
  credential: cert({
    projectId: env.FIREBASE_ADMIN_PROJECT_ID,
    clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY.replace(/\\n/g, "\n"),
  }),
});

const db = getFirestore();

/* ---------- დეტერმინისტული შემთხვევითობა ---------- */

let randomState = 20260807;
function random() {
  randomState |= 0;
  randomState = (randomState + 0x6d2b79f5) | 0;
  let t = Math.imul(randomState ^ (randomState >>> 15), 1 | randomState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)];
const between = (min, max) => min + Math.floor(random() * (max - min + 1));

/** ლათინური slug, იგივე წესით, რაც src/lib/slug.ts */
function makeSlug(name) {
  const map = {
    ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t",
    ი: "i", კ: "k", ლ: "l", მ: "m", ნ: "n", ო: "o", პ: "p", ჟ: "zh",
    რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "f", ქ: "q", ღ: "gh", ყ: "y",
    შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh",
    ჯ: "j", ჰ: "h",
  };
  return [...name.toLowerCase()]
    .map((char) => map[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * ფასი დიაპაზონში, ოღონდ ქვედა ბოლოსკენ გადახრილი.
 *
 * თანაბარი განაწილება ტყუილს ეუბნება ფასის ფილტრს: რეალურ კატალოგში იაფი
 * ნივთი ბევრია და ძვირი ცოტა, ანუ „150 ლარამდე" ფილტრი ნახევარს კი არა,
 * უმეტესობას უნდა აჩვენებდეს. ორი შემთხვევითი რიცხვის ნამრავლი ზუსტად
 * ასეთ დახრილ განაწილებას იძლევა.
 */
function priceIn([min, max]) {
  const skewed = random() * random();
  const raw = min + skewed * (max - min);
  // მრგვალდება ისე, როგორც მაღაზიები წერენ: 5-ის ჯერადი, თუ თანხა დიდია
  if (raw >= 200) return Math.round(raw / 10) * 10;
  if (raw >= 50) return Math.round(raw / 5) * 5;
  return Math.max(min, Math.round(raw));
}

/** ერთი ან ორი მეზობელი ასაკობრივი ჯგუფი კატეგორიის დიაპაზონიდან */
function ageGroupsFrom(allowed) {
  const start = Math.floor(random() * allowed.length);
  const groups = [allowed[start]];
  // დაახლოებით ნახევარი პროდუქტი ორ ჯგუფს ფარავს, როგორც რეალურად ხდება
  if (random() < 0.45 && allowed.length > 1) {
    const next = allowed[(start + 1) % allowed.length];
    if (next !== groups[0]) groups.push(next);
  }
  return [...new Set(groups)].sort((a, b) => AGES.indexOf(a) - AGES.indexOf(b));
}

/** ძებნის გრძელი კუდი: სახელის სიტყვები პლუს კატეგორია */
function tagsFor(name, categoryName, parentName) {
  const words = name
    .replace(/[„“"]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3);
  return [...new Set([...words.slice(0, 3), categoryName, parentName])];
}

async function loadCategories() {
  const snap = await db
    .collection("categories")
    .where("kind", "==", "product")
    .get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * ბრენდების სია ცალკე დოკუმენტში.
 * კატალოგის ფილტრი მას კითხულობს ერთი წაკითხვით, პროდუქტების სკანირების
 * ნაცვლად. სკანირება აქ ერთხელ ხდება და არა ყოველ ჩატვირთვაზე.
 */
async function writeBrandOptions() {
  const snap = await db
    .collection("products")
    .where("status", "==", "approved")
    .get();

  const all = new Set();
  /* ბრენდები განყოფილების მიხედვითაც. მიზეზი კატალოგში ჩანს: სათამაშოებში
     დგომისას ბრტყელი სია Pampers-საც და Bugaboo-საც სთავაზობდა, ანუ
     ოცდაათამდე ვარიანტს, რომელიც ცარიელ შედეგს აბრუნებდა. დაჯგუფება აქ
     უფასოა, რადგან პროდუქტები ისედაც ერთხელ იკითხება. */
  const byParent = {};

  snap.docs.forEach((doc) => {
    const data = doc.data();
    const brand = (data.brand ?? "").trim();
    if (!brand) return;
    all.add(brand);
    const parent = data.parentCategoryId;
    if (!parent) return;
    (byParent[parent] ??= new Set()).add(brand);
  });

  const brands = [...all].sort();
  const brandsByParent = Object.fromEntries(
    Object.entries(byParent).map(([parent, set]) => [parent, [...set].sort()])
  );

  await db
    .collection("settings")
    .doc("catalogFacets")
    .set({ brands, brandsByParent, updatedAt: Date.now() }, { merge: true });

  console.log(
    `ბრენდები დაფიქსირდა: ${brands.length} ცალი, ` +
      `${Object.keys(brandsByParent).length} განყოფილებაზე დაჯგუფებული`
  );
}

/**
 * ფოტოების რუკის დამახსოვრება.
 *
 * Cloudinary-ში ატვირთული დემო-ფოტოები პროდუქტებზეა მიბმული, პროდუქტებს კი
 * `clean` შლის. რუკა კატეგორიის სახელით ინახება ფაილში, ანუ გასუფთავების
 * შემდეგაც ვიცით, რომელ განყოფილებას რომელი ფოტო ეკუთვნის.
 */
async function capturePhotos() {
  const categories = await loadCategories();
  const nameById = new Map(categories.map((c) => [c.id, c.name]));

  const previous = existsSync(PHOTO_FILE)
    ? JSON.parse(readFileSync(PHOTO_FILE, "utf8"))
    : {};

  const snap = await db.collection("products").get();
  const map = { ...previous };
  let added = 0;

  snap.forEach((doc) => {
    const data = doc.data();
    const image = (data.images ?? [])[0];
    if (!image) return;
    const key = nameById.get(data.categoryId);
    if (!key || map[key]) return;
    map[key] = image;
    added++;
  });

  writeFileSync(PHOTO_FILE, `${JSON.stringify(map, null, 2)}\n`, "utf8");
  console.log(
    `ფოტოების რუკა: ${Object.keys(map).length} კატეგორია (ახალი: ${added})`
  );
  console.log(`შენახულია ${PHOTO_FILE}-ში, გასუფთავება მას აღარ შეეხება.`);
}

function loadPhotoMap() {
  if (!existsSync(PHOTO_FILE)) {
    console.warn(
      `  ყურადღება: ${PHOTO_FILE} ვერ მოიძებნა, პროდუქტები ფოტოს გარეშე შეიქმნება.\n` +
        "  ჯერ გაუშვი: node seed-catalog.mjs photos"
    );
    return {};
  }
  return JSON.parse(readFileSync(PHOTO_FILE, "utf8"));
}

async function backfill() {
  const categories = await loadCategories();
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId ?? null]));

  const snap = await db.collection("products").get();
  if (snap.empty) {
    console.log("პროდუქტი არ არის.");
    return;
  }

  let touched = 0;
  const batch = db.batch();

  snap.docs.forEach((doc) => {
    const data = doc.data();
    const parentCategoryId = parentOf.get(data.categoryId) ?? null;
    const effectivePrice = data.salePrice ?? data.price ?? 0;
    const inStock = (data.stock ?? 0) > 0;

    const same =
      data.parentCategoryId === parentCategoryId &&
      data.effectivePrice === effectivePrice &&
      data.inStock === inStock;
    if (same) return;

    batch.update(doc.ref, { parentCategoryId, effectivePrice, inStock });
    touched++;
  });

  if (touched === 0) {
    console.log(`ყველა პროდუქტი უკვე შევსებულია (${snap.size} ცალი).`);
  } else {
    await batch.commit();
    console.log(`შეივსო ${touched} პროდუქტი ${snap.size}-იდან.`);
  }

  await writeBrandOptions();
}

/** ულუფებად ჩაწერა: ერთ batch-ში 500 ოპერაციის ჭერია */
async function commitAll(writes) {
  for (let index = 0; index < writes.length; index += 400) {
    const batch = db.batch();
    for (const write of writes.slice(index, index + 400)) {
      batch.set(write.ref, write.data);
    }
    await batch.commit();
  }
}

async function deleteAll(docs) {
  for (let index = 0; index < docs.length; index += 400) {
    const batch = db.batch();
    for (const doc of docs.slice(index, index + 400)) batch.delete(doc.ref);
    await batch.commit();
  }
}

async function clean() {
  const products = await db
    .collection("products")
    .where("seedTag", "==", SEED_TAG)
    .get();
  await deleteAll(products.docs);

  /* სერვისებიც აქვე იშლება და არა ცალკე ბრძანებით: ისინი იმავე `seedTag`-ით
     იწერება და ცალკე გასუფთავება ნიშნავდა, რომ ერთი დავიწყებული ბრძანება
     ლაივ საიტზე დემო სერვისებს დატოვებდა. */
  const services = await db
    .collection("services")
    .where("seedTag", "==", SEED_TAG)
    .get();
  await deleteAll(services.docs);

  const vendors = await db
    .collection("vendors")
    .where("seedTag", "==", SEED_TAG)
    .get();
  await deleteAll(vendors.docs);

  console.log(
    products.empty && services.empty && vendors.empty
      ? "წასაშლელი სატესტო ჩანაწერი არ არის."
      : `წაიშალა ${products.size} პროდუქტი, ${services.size} სერვისი და ` +
          `${vendors.size} მაღაზია.`
  );

  await writeBrandOptions();
}

/* ==========================================================================
   გაშვების წინა გასუფთავება.

   `clean` სვამს კითხვას „რა დავთესე" და მხოლოდ `seedTag`-იან ჩანაწერებს
   შლის. ხელით შექმნილ სატესტო მონაცემს ის ვერ ხედავს, ანუ „გავასუფთავე და
   ინდექსაცია გავხსენი" ცოცხალ საიტზე ტოვებდა ხელით შექმნილ პროდუქტს,
   სატესტო შეკვეთას და ვენდორის ბალანსზე გამოგონილ ლარებს. სამივე ნახულია
   ბაზაში და არა ნავარაუდევი.

   `reset` სხვა კითხვას სვამს: „რა უნდა დარჩეს გაშვების დღეს". რჩება
   მხოლოდ ის, რაც პლატფორმისაა და ხელით არის აწყობილი: კატეგორიები,
   `settings/platform` და ცოცხალი ანგარიშები. დანარჩენი ტესტირების ნარჩენია.

   ორი დამცავი მექანიზმი:

   პირველი, ნაგულისხმევად არაფერს შლის. ჯერ ჩამონათვალს ბეჭდავს, რომ
   არა-seed ჩანაწერები თვალით შემოწმდეს, რადგან სწორედ ისინი შეიძლება
   აღმოჩნდეს ნამდვილი. წაშლა ცალკე დროშას ითხოვს.

   მეორე, `NEXT_PUBLIC_SITE_URL`-ის შევსების შემდეგ ბრძანება ითიშება. ეს
   ის ერთი ცვლადია, რომელიც ინდექსაციას ხსნის (`src/lib/site.ts`), ანუ
   მისი არსებობა ნიშნავს, რომ საიტი გაშვებულია და კოლექციებში ნამდვილი
   შეკვეთები დგას. ჩავარდნილი გადახდის ჩანაწერი მაშინ უკვე ერთადერთი
   წყაროა იმისა, რამდენი გადახდა ვერ სრულდება (იხ. AUDIT-ის მე-15 პუნქტი),
   და მისი წაშლა ინფორმაციის დაკარგვაა და არა გასუფთავება.
   ========================================================================== */

/** ერთი გვერდი ჩამონათვალში, რომ ასეული სახელი ეკრანს არ წაშალოს */
const PREVIEW = 15;

function listNames(docs, field = "name") {
  const names = docs.slice(0, PREVIEW).map((d) => d.get(field) ?? d.id);
  const rest = docs.length - names.length;
  return names.map((n) => `      ${n}`).join("\n") + (rest > 0 ? `\n      ... და კიდევ ${rest}` : "");
}

async function reset(confirmed) {
  if (env.NEXT_PUBLIC_SITE_URL) {
    console.log(
      "reset გაშვების წინა ხელსაწყოა და დაბლოკილია.\n" +
        "`.env.local`-ში `NEXT_PUBLIC_SITE_URL` შევსებულია, ანუ ინდექსაცია ღიაა\n" +
        "და კოლექციებში ნამდვილი შეკვეთები უნდა იდგეს. თუ მართლა გჭირდება,\n" +
        "ჯერ ეს ცვლადი მოხსენი."
    );
    return;
  }

  const [
    products,
    services,
    vendors,
    orders,
    subOrders,
    reviews,
    bookings,
    categoryRequests,
    notifications,
    payouts,
    users,
    categories,
  ] = await Promise.all([
    db.collection("products").get(),
    db.collection("services").get(),
    db.collection("vendors").get(),
    db.collection("orders").get(),
    db.collectionGroup("subOrders").get(),
    db.collection("reviews").get(),
    db.collection("bookingRequests").get(),
    db.collection("categoryRequests").get(),
    db.collectionGroup("notifications").get(),
    db.collectionGroup("payouts").get(),
    db.collection("users").get(),
    db.collection("categories").get(),
  ]);

  const seeded = (snap) => snap.docs.filter((d) => d.get("seedTag") === SEED_TAG);
  const manual = (snap) => snap.docs.filter((d) => d.get("seedTag") !== SEED_TAG);

  /* მაღაზია ერთადერთია, რაც ხელით შექმნილს გადაურჩება: ვენდორის დოკუმენტი
     ნამდვილ ანგარიშზეა მიბმული, ანუ მისი წაშლა ადამიანს პანელს ტეხს და არა
     კატალოგს ასუფთავებს. ბალანსი კი ნულდება, რადგან ის სატესტო შეკვეთიდან
     დაგროვდა და გაშვების დღეს გამოგონილ ვალდებულებას ნიშნავს. */
  const vendorsToDelete = seeded(vendors);
  const vendorsToKeep = manual(vendors);

  const manualProducts = manual(products);
  const manualServices = manual(services);

  console.log("წაიშლება:\n");
  console.log(`  პროდუქტი                 ${products.size}`);
  if (manualProducts.length > 0) {
    console.log(`    მათგან ხელით შექმნილი  ${manualProducts.length}`);
    console.log(listNames(manualProducts));
  }
  console.log(`  სერვისი                  ${services.size}`);
  if (manualServices.length > 0) {
    console.log(`    მათგან ხელით შექმნილი  ${manualServices.length}`);
    console.log(listNames(manualServices));
  }
  console.log(`  სატესტო მაღაზია          ${vendorsToDelete.length}`);
  console.log(`  შეკვეთა                  ${orders.size} (${subOrders.size} ქვე-შეკვეთა)`);
  console.log(`  შეფასება                 ${reviews.size}`);
  console.log(`  ჯავშნის მოთხოვნა         ${bookings.size}`);
  console.log(`  კატეგორიის მოთხოვნა      ${categoryRequests.size}`);
  console.log(`  შეტყობინება              ${notifications.size}`);
  console.log(`  გადარიცხვის ჩანაწერი     ${payouts.size}`);

  console.log("\nრჩება:\n");
  console.log(`  კატეგორია                ${categories.size}`);
  console.log(`  მომხმარებელი             ${users.size}`);
  console.log(`  settings/platform        ხელუხლებელი`);
  if (vendorsToKeep.length > 0) {
    console.log(`  ნამდვილი მაღაზია         ${vendorsToKeep.length}, ბალანსი ნულდება`);
    for (const vendor of vendorsToKeep) {
      const balance = vendor.get("pendingBalance") ?? 0;
      const debt = vendor.get("payoutDebt") ?? 0;
      console.log(
        `      ${vendor.get("businessName") ?? vendor.id}` +
          ` (ბალანსი ${balance}, ვალი ${debt})`
      );
    }
    console.log("\n  ამ მაღაზიების ტექსტი ხელით შეამოწმე: სატესტო აღწერა საჯარო გვერდზე რჩება.");
  }

  if (!confirmed) {
    console.log("\nარაფერი წაშლილა. დასადასტურებლად:\n  node seed-catalog.mjs reset --yes");
    return;
  }

  await deleteAll(products.docs);
  await deleteAll(services.docs);
  await deleteAll(vendorsToDelete);
  await deleteAll(subOrders.docs);
  await deleteAll(orders.docs);
  await deleteAll(reviews.docs);
  await deleteAll(bookings.docs);
  await deleteAll(categoryRequests.docs);
  await deleteAll(notifications.docs);
  await deleteAll(payouts.docs);

  /* ბალანსი ნულდება და არა კლებულობს წაშლილი შეკვეთების ჯამით: სრული
     გასუფთავების შემდეგ სწორი მნიშვნელობა ცნობილია და დელტების დათვლა
     მხოლოდ შეცდომის ადგილს ამატებდა. */
  const now = Date.now();
  const zeroed = [];
  for (const vendor of vendorsToKeep) {
    if ((vendor.get("pendingBalance") ?? 0) === 0 && (vendor.get("payoutDebt") ?? 0) === 0) {
      continue;
    }
    zeroed.push({
      ref: vendor.ref,
      data: { pendingBalance: 0, payoutDebt: 0, updatedAt: now },
    });
  }
  for (const user of users.docs) {
    if ((user.get("unreadNotifications") ?? 0) === 0) continue;
    zeroed.push({
      ref: user.ref,
      data: { unreadNotifications: 0, updatedAt: now },
    });
  }
  for (let index = 0; index < zeroed.length; index += 400) {
    const batch = db.batch();
    for (const write of zeroed.slice(index, index + 400)) {
      batch.update(write.ref, write.data);
    }
    await batch.commit();
  }

  console.log(`\nგასუფთავდა. ნულზე დაბრუნდა ${zeroed.length} დოკუმენტის მრიცხველი.`);
  await writeBrandOptions();
  console.log(
    "\nშემდეგი ნაბიჯი: `NEXT_PUBLIC_SITE_URL=https://www.all4kids.ge` Vercel-ზეც\n" +
      "და `.env.local`-შიც. ამის შემდეგ robots.txt იხსნება და ეს ბრძანება ითიშება."
  );
}

/**
 * სატესტო მაღაზიები.
 *
 * ერთი ვენდორის კატალოგი მარკეტპლეისს არ ჰგავს და ფილტრების დაპროექტებას
 * აბნევს: პროდუქტის ბარათზე მაღაზიის სახელი ყოველთვის ერთი და იგივე იქნება.
 * ეს ჩანაწერები `seedTag`-ით არის მონიშნული და `clean` მათაც შლის.
 */
async function seedVendors(now) {
  const existing = await db
    .collection("vendors")
    .where("seedTag", "==", SEED_TAG)
    .get();
  if (!existing.empty) {
    console.log(`მაღაზიები უკვე არსებობს: ${existing.size} ცალი`);
    return existing.docs.map((d) => ({
      id: d.id,
      share: VENDORS.find((v) => v.name === d.data().businessName)?.share ?? 10,
    }));
  }

  const writes = [];
  const created = [];

  VENDORS.forEach((vendor, index) => {
    const ref = db.collection("vendors").doc();
    created.push({ id: ref.id, share: vendor.share });
    writes.push({
      ref,
      data: {
        // სატესტო მაღაზიას მფლობელი ანგარიში არ აქვს: ის მხოლოდ კატალოგში ჩანს
        ownerUid: `seed-${ref.id}`,
        businessName: vendor.name,
        description: `${vendor.city}, საბავშვო ნივთების მაღაზია.`,
        contacts: { phone: `5${between(50, 99)}${between(100000, 999999)}` },
        status: "approved",
        deliveryFee: null,
        delivery: {
          tbilisi: pick([null, 5, 5, 7, 8, 0]),
          regions: pick([null, 10, 12, 12, 15]),
          freeOver: pick([null, null, 100, 150, 200]),
        },
        commissionPercent: null,
        pendingBalance: 0,
        seedTag: SEED_TAG,
        createdAt: now - (index + 1) * 86400000,
        updatedAt: now,
      },
    });
  });

  await commitAll(writes);
  console.log(`შეიქმნა ${writes.length} სატესტო მაღაზია.`);
  return created;
}

async function seed() {
  const now = Date.now();
  const categories = await loadCategories();
  const byName = new Map(categories.map((c) => [c.name, c]));
  const parentName = new Map(
    categories.filter((c) => c.parentId === null).map((c) => [c.id, c.name])
  );

  /* ერთი კატეგორიის ნივთები ერთ ფოტოს იზიარებენ. ეს დიზაინის სამუშაოსთვის
     საკმარისია და Cloudinary-ში ხელახლა ატვირთვას არ ითხოვს. თუ კატეგორიას
     საკუთარი ფოტო არ აქვს, დედა-განყოფილების რომელიმე ფოტო აიღება: „მაისური"
     „ზედა ტანსაცმლის" ფოტოთი ჯობია, ვიდრე ცარიელი ბარათი. */
  const photoByName = loadPhotoMap();
  const photoByParentName = {};
  for (const category of categories) {
    const photo = photoByName[category.name];
    if (!photo || !category.parentId) continue;
    const parentLabel = parentName.get(category.parentId);
    if (parentLabel && !photoByParentName[parentLabel]) {
      photoByParentName[parentLabel] = photo;
    }
  }

  const vendors = await seedVendors(now);
  const vendorPool = vendors.flatMap((v) => Array(v.share).fill(v.id));

  // კატეგორიებზე განაწილება წონების პროპორციულად
  const entries = Object.entries(CATALOG).filter(([name]) => {
    if (byName.has(name)) return true;
    console.warn(`  ყურადღება: კატეგორია „${name}" ბაზაში ვერ მოიძებნა, გამოტოვდა`);
    return false;
  });
  const totalWeight = entries.reduce((sum, [, spec]) => sum + spec.weight, 0);

  const writes = [];
  const stats = { sale: 0, outOfStock: 0, noPhoto: 0, noBrand: 0 };

  for (const [categoryName, spec] of entries) {
    const category = byName.get(categoryName);
    const count = Math.max(
      2,
      Math.round((spec.weight / totalWeight) * TOTAL_PRODUCTS)
    );
    const parent = category.parentId;
    const parentLabel = parentName.get(parent) ?? "";
    const photo =
      photoByName[categoryName] ?? photoByParentName[parentLabel] ?? null;

    for (let index = 0; index < count; index++) {
      const base = pick(spec.names);
      const mod = pick(spec.mods);
      const name = mod ? `${base}, ${mod}` : base;

      const price = priceIn(spec.price);
      // ფასდაკლება დაახლოებით ყოველ მეექვსეზე, 15-დან 40 პროცენტამდე
      const hasSale = random() < 0.17;
      const salePrice = hasSale
        ? Math.max(1, Math.round(price * (1 - between(15, 40) / 100)))
        : null;
      // ამოწურული დაახლოებით ყოველი მეთორმეტე: ფილტრს რამე უნდა გამოაკლდეს
      const stock = random() < 0.08 ? 0 : between(1, 25);
      const brand = pick(spec.brands);
      // ფოტოს გარეშე მცირე ნაწილი: ბარათის ცარიელი მდგომარეობაც უნდა ჩანდეს
      const withPhoto = photo && random() > 0.05;

      if (salePrice !== null) stats.sale++;
      if (stock === 0) stats.outOfStock++;
      if (!withPhoto) stats.noPhoto++;
      if (!brand) stats.noBrand++;

      const ref = db.collection("products").doc();
      const createdAt = now - Math.floor(random() * SPREAD_DAYS * 86400000);

      writes.push({
        ref,
        data: {
          vendorId: pick(vendorPool),
          name,
          slug: `${makeSlug(name)}-${ref.id.slice(0, 6).toLowerCase()}`,
          description:
            `${name}. ${categoryName}, ${parentLabel}. ` +
            "სატესტო აღწერა კატალოგისა და ფილტრების შესამოწმებლად.",
          price,
          salePrice,
          images: withPhoto ? [photo] : [],
          categoryId: category.id,
          stock,
          stockUpdatedAt: createdAt + Math.floor(random() * 20 * 86400000),
          ageGroups: ageGroupsFrom(spec.ages),
          gender: pick(spec.genders),
          brand,
          tags: tagsFor(name, categoryName, parentLabel),
          // იმავე წესით, რითიც src/services/products.ts წერს
          searchTokens: buildSearchTokens({
            name,
            brand,
            tags: tagsFor(name, categoryName, parentLabel),
            categoryName,
          }),
          status: "approved",
          ratingAvg: 0,
          ratingCount: 0,
          seedTag: SEED_TAG,
          createdAt,
          updatedAt: createdAt,
          // ფილტრაციის დუბლირებული ველები, იგივე წესით რაც services/products.ts-ში
          parentCategoryId: parent ?? null,
          effectivePrice: salePrice ?? price,
          onSale: isProductOnSale({ price, salePrice }),
          inStock: stock > 0,
        },
      });
    }
  }

  await commitAll(writes);

  console.log(`\nშეიქმნა ${writes.length} პროდუქტი ${entries.length} კატეგორიაში.`);
  console.log(
    `  ფასდაკლებით: ${stats.sale} | ამოწურული: ${stats.outOfStock} | ` +
      `ფოტოს გარეშე: ${stats.noPhoto} | ბრენდის გარეშე: ${stats.noBrand}`
  );

  await writeBrandOptions();
  console.log("წასაშლელად: node seed-catalog.mjs clean");
}

/* ==========================================================================
   სერვისები.

   ცალკე ბრძანებაა და არა `seed`-ის ნაწილი: პროდუქტების თესვა 280 ჩანაწერს
   წერს და მისი ხელახლა გაშვება ძვირია, სერვისების სია კი ხელით იწერება და
   უფრო ხშირად იცვლება.
   ========================================================================== */

/**
 * სერვისების მაღაზიები.
 *
 * პროდუქტების მაღაზიებისგან ცალკეა: სალონსა და ფოტოსტუდიას პროდუქტი არ
 * აქვთ და მათი გამოჩენა პროდუქტების ბარათებზე ცრუ სურათს დახატავდა.
 */
async function seedServiceVendors(now) {
  const byName = new Map();

  for (const [index, vendor] of SERVICE_VENDORS.entries()) {
    const existing = await db
      .collection("vendors")
      .where("businessName", "==", vendor.name)
      .limit(1)
      .get();

    if (!existing.empty) {
      byName.set(vendor.name, existing.docs[0].id);
      continue;
    }

    const ref = db.collection("vendors").doc();
    await ref.set({
      // სატესტო მაღაზიას მფლობელი ანგარიში არ აქვს: ის მხოლოდ საიტზე ჩანს
      ownerUid: `seed-${ref.id}`,
      businessName: vendor.name,
      description: `${vendor.city}, საბავშვო სერვისი.`,
      contacts: { phone: `5${between(50, 99)}${between(100000, 999999)}` },
      status: "approved",
      deliveryFee: null,
      commissionPercent: null,
      pendingBalance: 0,
      seedTag: SEED_TAG,
      createdAt: now - (index + 1) * 86400000,
      updatedAt: now,
    });
    byName.set(vendor.name, ref.id);
  }

  return byName;
}

/** კატეგორიის სახელი → ფოტო. ჩამოსატვირთად: node demo-photos.mjs services */
function loadServicePhotos() {
  return existsSync(PHOTO_FILE)
    ? JSON.parse(readFileSync(PHOTO_FILE, "utf8"))
    : {};
}

/**
 * უკვე დათესილ სერვისებზე ფოტოს განახლება.
 *
 * ცალკე გზაა, რადგან ფოტოები სერვისებზე გვიან დაემატა და მათი დადება არ
 * უნდა ნიშნავდეს მთელი კატალოგის ხელახლა თესვას.
 */
async function refreshServicePhotos(docs) {
  const photos = loadServicePhotos();
  const cats = await db.collection("categories").get();
  const nameById = new Map(cats.docs.map((d) => [d.id, d.data().name]));

  let updated = 0;
  for (const doc of docs) {
    const photo = photos[nameById.get(doc.data().categoryId)];
    if (!photo || doc.data().images?.[0] === photo) continue;
    await doc.ref.update({ images: [photo], updatedAt: Date.now() });
    updated += 1;
  }

  console.log(
    updated > 0
      ? `სატესტო სერვისები უკვე არსებობს: ${docs.length} ცალი. ` +
          `ფოტო განუახლდა ${updated}-ს.`
      : `სატესტო სერვისები უკვე არსებობს: ${docs.length} ცალი, ფოტოები ახალია. ` +
          "ტექსტის შესაცვლელად: node seed-catalog.mjs clean"
  );
}

async function seedServices() {
  const now = Date.now();

  const snap = await db
    .collection("categories")
    .where("kind", "==", "service")
    .get();
  const categories = new Map(snap.docs.map((d) => [d.data().name, { id: d.id, ...d.data() }]));

  if (categories.size === 0) {
    console.error(
      "სერვისის კატეგორია ბაზაში არ არის. ჯერ შექმენი /admin/categories-ზე."
    );
    return;
  }

  const existing = await db
    .collection("services")
    .where("seedTag", "==", SEED_TAG)
    .get();
  if (!existing.empty) {
    /* უკვე დათესილზე მხოლოდ ფოტოებს ვანახლებთ და ხელახლა არ ვთესავთ.

       ალტერნატივა `clean` იქნებოდა, ის კი პროდუქტების კატალოგსაც წაშლიდა:
       280 პროდუქტის ხელახლა შექმნა ხუთი ფოტოს გამო აშკარად არათანაბარი
       გაცვლაა. ტექსტის შესაცვლელად `clean` კვლავ საჭიროა. */
    await refreshServicePhotos(existing.docs);
    return;
  }

  const vendorIds = await seedServiceVendors(now);

  /* ფოტო კატეგორიიდან მოსდევს და არა თითოეულ სერვისს ცალკე: დემო მონაცემზე
     უნიკალური კადრი ვიზუალურად არაფერს მატებს, ხოლო რუკა `clean`-ს
     გადაურჩება, ანუ ხელახალი თესვა ფოტოებს არ კარგავს. */
  const photos = loadServicePhotos();
  let withoutPhoto = 0;

  const writes = [];

  SERVICES.forEach((service, index) => {
    const category = categories.get(service.category);
    /* ხმამაღლა ვჩერდებით და ჩუმად არ ვტოვებთ: კატეგორიის გარეშე ჩაწერილი
       სერვისი კატალოგის ფილტრში უბრალოდ არ გამოჩნდება და მიზეზი ვერსად
       გამოჩნდება. */
    if (!category) {
      throw new Error(`კატეგორია ვერ მოიძებნა: „${service.category}"`);
    }

    const vendorId = vendorIds.get(service.vendor);
    if (!vendorId) {
      throw new Error(`მაღაზია ვერ მოიძებნა: „${service.vendor}"`);
    }

    const photo = photos[category.name];
    if (!photo) withoutPhoto += 1;

    const ref = db.collection("services").doc();
    writes.push({
      ref,
      data: {
        vendorId,
        name: service.name,
        slug: `${makeSlug(service.name)}-${ref.id.slice(0, 6).toLowerCase()}`,
        description: service.description,
        priceInfo: service.priceInfo,
        // ფოტოს გარეშე ბარათი ტონირებულ სლოტს ხატავს და გატეხილი არ ჩანს
        images: photo ? [photo] : [],
        categoryId: category.id,
        parentCategoryId: category.parentId ?? null,
        cities: service.cities,
        ageGroups: AGES.filter((age) => service.ages.includes(age)),
        tags: service.tags ?? [],
        // იგივე წესი, რაც `src/services/services.ts`-ში
        searchTokens: buildSearchTokens({
          name: service.name,
          tags: service.tags ?? [],
          categoryName: category.name,
        }),
        status: "approved",
        ratingAvg: 0,
        ratingCount: 0,
        seedTag: SEED_TAG,
        createdAt: now - index * 3600000,
        updatedAt: now,
      },
    });
  });

  await commitAll(writes);
  console.log(`შეიქმნა ${writes.length} სერვისი ${vendorIds.size} მაღაზიაში.`);
  if (withoutPhoto > 0) {
    console.log(
      `  ${withoutPhoto} სერვისი ფოტოს გარეშე. ჩამოსატვირთად: ` +
        "node demo-photos.mjs services"
    );
  }
  console.log("წასაშლელად: node seed-catalog.mjs clean");
}

const mode = process.argv[2] ?? "seed";
if (mode === "reset") await reset(process.argv.includes("--yes"));
else if (mode === "clean") await clean();
else if (mode === "backfill") await backfill();
else if (mode === "photos") await capturePhotos();
else if (mode === "services") await seedServices();
else await seed();

process.exit(0);
