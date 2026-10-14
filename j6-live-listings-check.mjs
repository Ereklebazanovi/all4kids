/** მხოლოდ წაკითხვა: ადმინის სიების ინდექსები ცოცხალ ბაზაზე. */
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
}) });
const db = getFirestore();
let failed = 0;
for (const kind of ["products", "services"]) {
  const vendor = await db.collection("vendors").orderBy("createdAt", "desc").limit(1).get();
  for (const vendorId of [null, vendor.docs[0]?.id].filter(id => id !== undefined)) {
    for (const status of ["pending", "approved", "rejected", "suspended"]) {
      const label = `${kind}/${status}/${vendorId ? "მაღაზიით" : "ყველა მაღაზია"}`;
      try {
        let q = db.collection(kind).where("status", "==", status);
        if (vendorId) q = q.where("vendorId", "==", vendorId);
        const count = (await q.count().get()).data().count;
        q = q.orderBy("createdAt", status === "pending" ? "asc" : "desc").limit(20);
        const first = await q.get();
        const second = first.empty ? null : await q.startAfter(first.docs.at(-1)).get();
        const ids = [...first.docs, ...(second?.docs ?? [])].map(doc => doc.id);
        if (new Set(ids).size !== ids.length) throw new Error("კურსორმა ჩანაწერი გაიმეორა");
        console.log(`✓ ${label}: count=${count}, გვერდები=${first.size}/${second?.size ?? 0}`);
      } catch (error) {
        failed++;
        console.error(`✗ ${label}: ${error.message}`);
      }
    }
  }
}
console.log(`წაკითხვითი შემოწმება: ${16 - failed}/16`);
process.exitCode = failed ? 1 : 0;
