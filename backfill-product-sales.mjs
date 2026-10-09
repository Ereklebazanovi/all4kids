/**
 * ძველი პროდუქტების ფასდაკლების ნიშნულის შევსება.
 * node --env-file=.env.local backfill-product-sales.mjs          (მხოლოდ ანგარიში)
 * node --env-file=.env.local backfill-product-sales.mjs apply    (მხოლოდ onSale)
 *
 * ფასი, მარაგი, სტატუსი და updatedAt არ იცვლება. ტრანზაქცია ფასს ხელახლა
 * კითხულობს, რომ ერთდროულმა რედაქტირებამ მოძველებული ნიშნული არ დატოვოს.
 */
import { cert, initializeApp } from "firebase-admin/app";
import { FieldPath, getFirestore } from "firebase-admin/firestore";
import { isProductOnSale } from "./src/lib/product-sale.mjs";

const mode = process.argv[2];
if (mode && mode !== "apply") throw new Error("გამოიყენეთ apply ან გაუშვით არგუმენტის გარეშე");
initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
}) });
const db = getFirestore();
const stats = { checked: 0, discounted: 0, missing: 0, stale: 0, invalidSalePrice: 0, updated: 0 };
let cursor;
while (true) {
  let q = db.collection("products").orderBy(FieldPath.documentId()).limit(100)
    .select("price", "salePrice", "onSale");
  if (cursor) q = q.startAfter(cursor);
  const snap = await q.get();
  if (snap.empty) break;
  for (const doc of snap.docs) {
    const product = doc.data();
    const expected = isProductOnSale(product);
    stats.checked++;
    if (expected) stats.discounted++;
    if (product.salePrice != null && !expected) stats.invalidSalePrice++;
    if (product.onSale === expected) continue;
    if (product.onSale === undefined) stats.missing++;
    else stats.stale++;
    if (mode === "apply") {
      const changed = await db.runTransaction(async (tx) => {
        const current = await tx.get(doc.ref);
        if (!current.exists) return false;
        const data = current.data();
        const onSale = isProductOnSale(data);
        if (data.onSale === onSale) return false;
        tx.update(doc.ref, { onSale });
        return true;
      });
      if (changed) stats.updated++;
    }
  }
  cursor = snap.docs.at(-1);
}
console.log(JSON.stringify({ mode: mode ?? "read-only", ...stats }));
