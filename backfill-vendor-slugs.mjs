/**
 * მაღაზიის მისამართის შევსება არსებულ ვენდორებზე.
 *
 * `slug` ვენდორს განაცხადის მომენტიდან ეწერება და დამტკიცებისას იყინება,
 * მაგრამ ეს ველი მოგვიანებით დაემატა: მანამდე შექმნილ ვენდორებს ის არ
 * აქვთ და მათი გვერდი `/shops/...` არ იხსნება. ეს სკრიპტი მათ ავსებს.
 *
 * ტრანსლიტერაციის წესი აქ **არ მეორდება**: `src/lib/slug.ts` ერთადერთი
 * წყაროა და ორი ასლი ერთ დღეს დაშორდებოდა, ანუ backfill სხვა მისამართებს
 * დაწერდა, ვიდრე აპლიკაცია წერს.
 *
 * გაშვება:
 *   node --env-file=.env.local backfill-vendor-slugs.mjs
 *   node --env-file=.env.local backfill-vendor-slugs.mjs --dry
 */

import { readFileSync } from "node:fs";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

/* `slug.ts` TypeScript-ია და Node-ს პირდაპირ არ შეუძლია მისი წაკითხვა.
   კოპირების ნაცვლად ფაილიდან ამოგვაქვს ცხრილი და ფუნქცია: ასე წესი ისევ
   ერთ ადგილას რჩება და განსხვავება მაშინვე შესამჩნევია. */
const source = readFileSync("src/lib/slug.ts", "utf8");
const table = source.match(/const KA_TO_LATIN[^=]*=\s*({[\s\S]*?});/);
if (!table) {
  console.error("KA_TO_LATIN ვერ მოიძებნა src/lib/slug.ts-ში");
  process.exit(1);
}

const KA_TO_LATIN = Function(`return ${table[1]}`)();

function makeSlug(name) {
  const base = [...name.toLowerCase()]
    .map((ch) => KA_TO_LATIN[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const suffix = Math.random().toString(36).slice(2, 7);
  return base ? `${base}-${suffix}` : `item-${suffix}`;
}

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

const snap = await db.collection("vendors").get();
console.log(`${snap.size} ვენდორი\n`);

/* დაკავებული მისამართები ერთხელ იკითხება და მეხსიერებაში ივსება: ყოველ
   ვენდორზე ცალკე მოთხოვნა იმავე კოლექციაზე ზედმეტი წაკითხვაა. */
const taken = new Set();
for (const doc of snap.docs) {
  const slug = doc.data().slug;
  if (slug) taken.add(slug);
}

let filled = 0;
let skipped = 0;

for (const doc of snap.docs) {
  const vendor = doc.data();

  if (vendor.slug) {
    skipped += 1;
    continue;
  }

  const withSuffix = makeSlug(vendor.businessName ?? "");
  const base = withSuffix.replace(/-[a-z0-9]{5}$/, "");
  const slug = base && !taken.has(base) ? base : withSuffix;
  taken.add(slug);

  const now = Date.now();
  /* დამტკიცებული მაღაზია უკვე საჯაროა, ანუ მისი მისამართი მაშინვე
     იყინება. მოლოდინში მყოფს არა: მისი დასახელება ჯერ შეიძლება
     შეიცვალოს და დამტკიცებისას მისამართი თავიდან გადაითვლება. */
  const lock = vendor.status === "approved" ? { slugLockedAt: now } : {};

  console.log(
    `${(vendor.businessName ?? "უსახელო").padEnd(28)} → ${slug}` +
      (vendor.status === "approved" ? "  (გაყინული)" : "")
  );

  if (!dry) {
    await doc.ref.update({ slug, ...lock, updatedAt: now });
  }
  filled += 1;
}

console.log(
  `\n${dry ? "სცადა (--dry, არაფერი ჩაწერილა)" : "შეივსო"}: ${filled}, ` +
    `უკვე ჰქონდა: ${skipped}`
);
