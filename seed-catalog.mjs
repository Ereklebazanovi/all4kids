/**
 * კატალოგის სამუშაო სკრიპტი.
 *
 *   node seed-catalog.mjs backfill   → ავსებს ფილტრაციის ველებს ძველ პროდუქტებში
 *   node seed-catalog.mjs seed       → ქმნის მცირე სატესტო ნაკრებს
 *   node seed-catalog.mjs clean      → შლის მხოლოდ ამ სკრიპტით შექმნილს
 *
 * `backfill` აუცილებელია ერთხელ: `parentCategoryId`, `effectivePrice` და
 * `inStock` ველების გარეშე პროდუქტი ახალ ფილტრებში უბრალოდ არ გამოჩნდება.
 *
 * ყველა სატესტო ჩანაწერს აქვს ველი `seedTag`, ამიტომ წაშლა უსაფრთხოა
 * და რეალურ პროდუქტებს არ ეხება.
 */

import { readFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const SEED_TAG = "filter-demo";
const SEED_COUNT = 20;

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

  const brands = [
    ...new Set(snap.docs.map((d) => (d.data().brand ?? "").trim()).filter(Boolean)),
  ].sort();

  await db
    .collection("settings")
    .doc("catalogFacets")
    .set({ brands, updatedAt: Date.now() }, { merge: true });

  console.log(
    `ბრენდები დაფიქსირდა: ${brands.length ? brands.join(", ") : "არცერთი"}`
  );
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

async function clean() {
  const snap = await db
    .collection("products")
    .where("seedTag", "==", SEED_TAG)
    .get();

  if (snap.empty) {
    console.log("წასაშლელი სატესტო პროდუქტი არ არის.");
  } else {
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    console.log(`წაიშალა ${snap.size} სატესტო პროდუქტი.`);
  }

  await writeBrandOptions();
}

async function seed() {
  const vendorSnap = await db
    .collection("vendors")
    .where("status", "==", "approved")
    .limit(1)
    .get();

  if (vendorSnap.empty) {
    console.error("დამტკიცებული ვენდორი ვერ მოიძებნა.");
    process.exit(1);
  }
  const vendorId = vendorSnap.docs[0].id;
  console.log(`ვენდორი: ${vendorSnap.docs[0].data().businessName}`);

  const categories = await loadCategories();
  const children = categories.filter((c) => c.parentId !== null);
  if (children.length === 0) {
    console.error("ქვე-კატეგორიები ვერ მოიძებნა.");
    process.exit(1);
  }

  const ages = ["0-1", "1-3", "3-6", "6-9", "9-12", "12+"];
  const genders = ["girl", "boy", "unisex"];
  const brands = ["Chicco", "LEGO", "Reima", "Fisher-Price", ""];

  const now = Date.now();
  const batch = db.batch();

  // ოცი პროდუქტი, ქვე-კატეგორიებზე გაბნეული, ატრიბუტების მრავალფეროვნებით
  for (let seq = 1; seq <= SEED_COUNT; seq++) {
    const category = children[(seq * 5) % children.length];
    const ageStart = seq % ages.length;
    const ageGroups = [ages[ageStart]];
    if (seq % 3 === 0) ageGroups.push(ages[(ageStart + 1) % ages.length]);

    const price = 15 + ((seq * 17) % 240);
    const salePrice = seq % 5 === 0 ? Math.round(price * 0.75) : null;
    const stock = seq % 7 === 0 ? 0 : 3 + (seq % 12);
    const name = `სატესტო ნივთი ${seq}, ${category.name}`;
    const ref = db.collection("products").doc();

    batch.set(ref, {
      vendorId,
      name,
      slug: `${makeSlug(name)}-${ref.id.slice(0, 5)}`,
      description:
        "სატესტო აღწერა ფილტრების შესამოწმებლად. ეს ჩანაწერი დროებითია.",
      price,
      salePrice,
      images: [],
      categoryId: category.id,
      stock,
      ageGroups,
      gender: genders[seq % genders.length],
      brand: brands[seq % brands.length],
      tags: [],
      status: "approved",
      ratingAvg: 0,
      ratingCount: 0,
      seedTag: SEED_TAG,
      createdAt: now - seq * 60000,
      updatedAt: now,
      // ფილტრაციის დუბლირებული ველები, იგივე წესით რაც services/products.ts-ში
      parentCategoryId: category.parentId ?? null,
      effectivePrice: salePrice ?? price,
      inStock: stock > 0,
    });
  }

  await batch.commit();
  console.log(`შეიქმნა ${SEED_COUNT} სატესტო პროდუქტი.`);
  await writeBrandOptions();
  console.log("წასაშლელად: node seed-catalog.mjs clean");
}

const mode = process.argv[2] ?? "seed";
if (mode === "clean") await clean();
else if (mode === "backfill") await backfill();
else await seed();

process.exit(0);
