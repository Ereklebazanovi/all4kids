/**
 * ერთჯერადი შევსება: `awaitingPayout` ძველ ქვე-შეკვეთებზე.
 *
 * რატომ არის საჭირო: Firestore ტოლობის მოთხოვნაში **არ აბრუნებს** დოკუმენტს,
 * რომელსაც ეს ველი ფიზიკურად არ აქვს. ანუ ველის დამატებამდე შექმნილი
 * ქვე-შეკვეთა გადარიცხვების სიაში საერთოდ არ გამოჩნდებოდა და ვენდორს
 * თანხა ჩუმად არ გადაერიცხებოდა.
 *
 * წესი ერთია და იმეორებს იმას, რასაც `src/lib/server/orders.ts` წერს:
 * გადასარიცხია, თუ მშობელი შეკვეთა გადახდილია, ქვე-შეკვეთა გაუქმებული არაა
 * და გადარიცხვა ჯერ არ გატარებულა.
 *
 * უსაფრთხოა და გამეორებადი: ჩაწერა მხოლოდ იმ დოკუმენტებზე ხდება, სადაც
 * მნიშვნელობა განსხვავდება.
 *
 *   node --env-file=.env.local backfill-payouts.mjs         # მხოლოდ ჩვენება
 *   node --env-file=.env.local backfill-payouts.mjs apply   # ჩაწერა
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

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

/** getAll ერთ მოთხოვნაში ბევრს ვერ იტევს, ამიტომ ულუფებად */
async function readOrders(ids) {
  const orders = new Map();
  for (let index = 0; index < ids.length; index += 200) {
    const refs = ids
      .slice(index, index + 200)
      .map((id) => db.collection("orders").doc(id));
    const snaps = await db.getAll(...refs);
    for (const snap of snaps) {
      if (snap.exists) orders.set(snap.id, snap.data());
    }
  }
  return orders;
}

const subsSnap = await db.collectionGroup("subOrders").get();
console.log(`ქვე-შეკვეთა სულ: ${subsSnap.size}`);

if (subsSnap.empty) {
  console.log("შესავსები არაფერია.");
  process.exit(0);
}

const orderIds = [
  ...new Set(subsSnap.docs.map((doc) => doc.ref.parent.parent.id)),
];
const orders = await readOrders(orderIds);

const changes = [];
let missingOrder = 0;

for (const doc of subsSnap.docs) {
  const sub = doc.data();
  const order = orders.get(doc.ref.parent.parent.id);

  /* მშობელი შეკვეთის გარეშე ვერაფერს ვიტყვით, გადახდილია თუ არა.
     `false` უსაფრთხო არჩევანია: ის ჩანაწერს გადარიცხვების სიიდან მალავს
     და არა პირიქით, ანუ ვერავის ვერ გადაერიცხება ის, რაც არ ეკუთვნის. */
  if (!order) missingOrder += 1;

  const shouldAwait =
    order?.paymentStatus === "paid" &&
    sub.status !== "cancelled" &&
    (sub.paidOutAt ?? null) === null;

  if (sub.awaitingPayout !== shouldAwait) {
    changes.push({ ref: doc.ref, sub, shouldAwait });
  }
}

console.log(`შესაცვლელი: ${changes.length}`);
if (missingOrder > 0) {
  console.log(`მშობელი შეკვეთის გარეშე: ${missingOrder} (მოინიშნება false-ად)`);
}

for (const { sub, shouldAwait } of changes) {
  console.log(
    `  ${sub.orderId?.slice(0, 8)} / ${sub.vendorId?.slice(0, 8)} ` +
      `status=${sub.status} paidOutAt=${sub.paidOutAt} ` +
      `→ awaitingPayout=${shouldAwait} (${sub.vendorEarnings} ლარი)`
  );
}

if (!apply) {
  console.log("\nეს იყო მხოლოდ ჩვენება. ჩასაწერად: `... backfill-payouts.mjs apply`");
  process.exit(0);
}

// ერთ batch-ში 500 ჩაწერის ჭერია
for (let index = 0; index < changes.length; index += 400) {
  const batch = db.batch();
  for (const change of changes.slice(index, index + 400)) {
    batch.update(change.ref, { awaitingPayout: change.shouldAwait });
  }
  await batch.commit();
}

console.log(`\nჩაიწერა: ${changes.length} ქვე-შეკვეთა`);
