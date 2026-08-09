/**
 * ერთჯერადი შევსება ძველ ქვე-შეკვეთებზე: მიტანის მონაცემები და გადახდის
 * სტატუსი, ანუ `customerName`, `customerPhone`, `city`, `deliveryAddress`
 * და `paymentStatus`.
 *
 * რატომ არის საჭირო: ვენდორის პანელი ახლა პირდაპირ ქვე-შეკვეთებს ეკითხება
 * და მშობელ შეკვეთას აღარ კითხულობს. Firestore მოთხოვნაში **არ აბრუნებს**
 * დოკუმენტს, რომელსაც ველი ფიზიკურად არ აქვს, ანუ ამ ველების დამატებამდე
 * შექმნილი ქვე-შეკვეთა ვენდორის სიიდან ჩუმად გაქრებოდა. ვენდორი იფიქრებდა,
 * რომ შეკვეთა გაუქმდა.
 *
 * წყარო ერთია: მშობელი შეკვეთა. აქ არაფერი ითვლება, მხოლოდ გადმოიწერება.
 *
 * უსაფრთხოა და გამეორებადი: ჩაწერა მხოლოდ იმ დოკუმენტებზე ხდება, სადაც
 * მნიშვნელობა აკლია ან განსხვავდება.
 *
 *   node --env-file=.env.local backfill-suborders.mjs         # მხოლოდ ჩვენება
 *   node --env-file=.env.local backfill-suborders.mjs apply   # ჩაწერა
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

const ordersSnap = await db.collection("orders").get();
console.log(`შეკვეთა სულ: ${ordersSnap.size}`);

const changes = [];
let checked = 0;

for (const orderDoc of ordersSnap.docs) {
  const order = orderDoc.data();
  const subsSnap = await orderDoc.ref.collection("subOrders").get();

  for (const subDoc of subsSnap.docs) {
    checked += 1;
    const sub = subDoc.data();

    const wanted = {
      customerName: order.customerName ?? "",
      customerPhone: order.customerPhone ?? "",
      city: order.city ?? "",
      deliveryAddress: order.deliveryAddress ?? "",
      paymentStatus: order.paymentStatus,
    };

    const diff = {};
    for (const [key, value] of Object.entries(wanted)) {
      if (sub[key] !== value) diff[key] = value;
    }
    if (Object.keys(diff).length === 0) continue;

    changes.push({ ref: subDoc.ref, path: `${orderDoc.id}/${subDoc.id}`, diff });
  }
}

console.log(`ქვე-შეკვეთა შემოწმდა: ${checked}`);

if (changes.length === 0) {
  console.log("ყველა უკვე შევსებულია, ჩასაწერი არაფერია.");
  process.exit(0);
}

console.log(`შესავსებია: ${changes.length}`);
for (const change of changes.slice(0, 20)) {
  console.log(`  ${change.path}: ${Object.keys(change.diff).join(", ")}`);
}
if (changes.length > 20) console.log(`  ... და კიდევ ${changes.length - 20}`);

if (!apply) {
  console.log("\nეს მშრალი გაშვება იყო. ჩასაწერად დაამატე `apply`.");
  process.exit(0);
}

/** ერთ batch-ში 500 ოპერაციის ჭერია */
const now = Date.now();
for (let index = 0; index < changes.length; index += 400) {
  const batch = db.batch();
  for (const change of changes.slice(index, index + 400)) {
    batch.update(change.ref, { ...change.diff, updatedAt: now });
  }
  await batch.commit();
}

console.log(`ჩაიწერა ${changes.length} ქვე-შეკვეთა.`);
