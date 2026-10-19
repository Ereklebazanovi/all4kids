/**
 * ფულის ველების შემოწმება ცოცხალ ბაზაში: `pendingBalance`, `payoutDebt`
 * და `refundedAmount`.
 *
 * რატომ არის საჭირო: ეს ველები ადრე `FieldValue.increment`-ით იცვლებოდა,
 * Firestore კი ჯამს დამრგვალების გარეშე ითვლის. ცოცხალ ტესტზე ვენდორის
 * ბალანსში 0.10-ის ნაცვლად 0.0999… ჩაიწერა. კოდი უკვე ამრგვალებს (იხ.
 * `money`, src/lib/server/orders.ts), ეს სკრიპტი კი იმას ასწორებს, რაც
 * მანამდე ჩაიწერა.
 *
 * `pendingBalance` მარტო დამრგვალებით არ მოწმდება, ის თავიდან ითვლება:
 * ის უნდა უდრიდეს ვენდორის იმ ქვე-შეკვეთების `vendorEarnings`-ის ჯამს,
 * რომლებიც გადარიცხვას ელოდება (`awaitingPayout == true`). გადახდა ამ ორს
 * ერთად ზრდის, გაუქმება და გადარიცხვა ერთად ამცირებს. `payoutDebt`-ს და
 * `refundedAmount`-ს ასეთი წყარო არ აქვს, ამიტომ მათზე მხოლოდ თეთრამდე
 * დამრგვალება მოწმდება.
 *
 * ორი სახის შედეგია და მხოლოდ პირველი სწორდება ავტომატურად:
 *   ნარჩენი: სხვაობა თეთრის ნახევარზე ნაკლებია, ანუ ათწილადის კვალია.
 *   სხვაობა: თეთრზე მეტია. ეს უკვე ნამდვილი შეუსაბამობაა და ადამიანმა
 *            უნდა ნახოს, რატომ, ამიტომ სკრიპტი მას არ ეხება.
 *
 *   node --env-file=.env.local balance-check.mjs         # მხოლოდ მოხსენება
 *   node --env-file=.env.local balance-check.mjs apply   # ნარჩენის გასწორება
 *
 * ღირებულება: ყველა ვენდორი, მათი გადასარიცხი ქვე-შეკვეთები და ის
 * შეკვეთები, რომლებზეც რამე დაბრუნდა. მთელი შეკვეთების ისტორია არ იკითხება.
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

const money = (value) => Math.round(value * 100) / 100;
const tetri = (value) => Math.round(value * 100);
/** თეთრის ნახევარზე ნაკლები სხვაობა ათწილადის კვალია და არა შეცდომა */
const isResidue = (stored, expected) =>
  Math.abs(stored - expected) < 0.005 && stored !== expected;

/* იგივე პირობები, რასაც `maturedQuery` (payouts.ts) იყენებს, ოღონდ ვადის
   გარეშე. `payoutEligibleAt`-ის ზედა ზღვარი იმიტომ დგას, რომ ამ სამი ველის
   ინდექსი უკვე არსებობს და ახალი არ დაგვჭირდეს. */
function awaitingQuery(vendorId) {
  return db
    .collectionGroup("subOrders")
    .where("vendorId", "==", vendorId)
    .where("awaitingPayout", "==", true)
    .where("payoutEligibleAt", "<=", Number.MAX_SAFE_INTEGER);
}

function expectedBalance(subsSnap) {
  return money(
    subsSnap.docs.reduce((sum, doc) => sum + (doc.data().vendorEarnings ?? 0), 0)
  );
}

const residues = [];
const mismatches = [];

/* --- ვენდორები --- */

const vendorsSnap = await db.collection("vendors").get();
console.log(`ვენდორი სულ: ${vendorsSnap.size}`);

for (const vendorDoc of vendorsSnap.docs) {
  const vendor = vendorDoc.data();
  const name = vendor.businessName ?? vendorDoc.id;
  const subsSnap = await awaitingQuery(vendorDoc.id).get();

  const stored = vendor.pendingBalance ?? 0;
  const expected = expectedBalance(subsSnap);
  if (isResidue(stored, expected)) {
    residues.push({ kind: "pendingBalance", ref: vendorDoc.ref, name, stored, expected });
  } else if (tetri(stored) !== tetri(expected)) {
    mismatches.push(
      `${name} (${vendorDoc.id}): ბალანსი ${stored}, გადასარიცხი ჩანაწერების ჯამი ${expected} (${subsSnap.size} ჩანაწერი)`
    );
  }

  const debt = vendor.payoutDebt;
  if (typeof debt === "number" && debt !== money(debt)) {
    residues.push({ kind: "payoutDebt", ref: vendorDoc.ref, name, stored: debt, expected: money(debt) });
  }
}

/* --- შეკვეთები, რომლებზეც თანხა დაბრუნდა --- */

const refundedSnap = await db.collection("orders").where("refundedAmount", ">", 0).get();
console.log(`შეკვეთა დაბრუნებული თანხით: ${refundedSnap.size}`);

for (const orderDoc of refundedSnap.docs) {
  const amount = orderDoc.data().refundedAmount;
  if (amount !== money(amount)) {
    residues.push({ kind: "refundedAmount", ref: orderDoc.ref, name: `შეკვეთა ${orderDoc.id}`, stored: amount, expected: money(amount) });
  }
}

/* --- მოხსენება --- */

console.log("");
if (residues.length === 0) {
  console.log("ათწილადის ნარჩენი არსად არის.");
} else {
  console.log(`ათწილადის ნარჩენი: ${residues.length}`);
  for (const item of residues) {
    console.log(`  ${item.name}: ${item.kind} ${item.stored} -> ${item.expected}`);
  }
}

if (mismatches.length === 0) {
  console.log("ნამდვილი შეუსაბამობა არ არის: ყველა ბალანსი თავის ჩანაწერებს ემთხვევა.");
} else {
  console.log(`\nნამდვილი შეუსაბამობა: ${mismatches.length}. ეს ავტომატურად არ სწორდება, ჯერ მიზეზი უნდა გაირკვეს.`);
  for (const line of mismatches) console.log(`  ${line}`);
  process.exitCode = 1;
}

/* --- გასწორება --- */

if (!apply) {
  if (residues.length > 0) console.log("\nჩასაწერად გაუშვით `apply`-ით.");
} else {
  /* თითოეული ჩაწერა ცალკე ტრანზაქციაშია და მნიშვნელობას თავიდან კითხულობს:
     მოხსენებასა და ჩაწერას შორის შეიძლება ნამდვილი გადახდა შემოვიდეს, და
     ძველ რიცხვზე ჩაწერა მას წაშლიდა. */
  let fixed = 0;
  for (const item of residues) {
    const done = await db.runTransaction(async (tx) => {
      const snap = await tx.get(item.ref);
      const current = snap.data()?.[item.kind];
      if (typeof current !== "number") return false;

      let next = money(current);
      if (item.kind === "pendingBalance") {
        next = expectedBalance(await tx.get(awaitingQuery(item.ref.id)));
        if (!isResidue(current, next)) return false;
      } else if (current === next) {
        return false;
      }
      tx.update(item.ref, { [item.kind]: next, updatedAt: Date.now() });
      return true;
    });
    console.log(`  ${done ? "გასწორდა" : "გამოტოვდა, მნიშვნელობა შეიცვალა"}: ${item.name} ${item.kind}`);
    if (done) fixed++;
  }
  console.log(`\nგასწორდა ${fixed} / ${residues.length}.`);
}
