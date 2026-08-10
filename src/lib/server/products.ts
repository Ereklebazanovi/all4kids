import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { CATALOG_FACETS_DOC } from "@/lib/firebase/collections";
import { notify } from "@/lib/server/notify";
import type { Product } from "@/types";

export class ModerationError extends Error {}

/**
 * ბრენდის დამატება ფილტრის სიაში, სერვერიდან.
 *
 * იგივე ლოგიკა, რაც `services/catalog-facets.ts`-ში, ოღონდ Admin SDK-ით:
 * მოდერაცია API-ზე გადმოვიდა და კლიენტის ფუნქცია იქ ვერ გამოიძახება.
 * `arrayUnion` და `set(merge)` აქაც იმავე მიზეზით: ორი ადმინის ერთდროული
 * დამტკიცება ერთმანეთს არ უნდა გადააფაროს, სუფთა ბაზაზე კი დოკუმენტი ჯერ
 * არ არსებობს.
 */
async function rememberBrand(
  brand: string | undefined,
  parentCategoryId: string | null | undefined
): Promise<void> {
  const clean = brand?.trim();
  if (!clean) return;

  await adminDb
    .collection(COLLECTIONS.settings)
    .doc(CATALOG_FACETS_DOC)
    .set(
      {
        brands: FieldValue.arrayUnion(clean),
        ...(parentCategoryId
          ? {
              brandsByParent: {
                [parentCategoryId]: FieldValue.arrayUnion(clean),
              },
            }
          : {}),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
}

/**
 * პროდუქტის მოდერაცია.
 *
 * ადრე ეს ადმინის ბრაუზერიდან პირდაპირ Firestore-ში იწერებოდა. სერვერზე
 * გადმოვიდა ერთი მიზეზით: ვენდორს უნდა შეატყობინოს. სხვისთვის შეტყობინების
 * ჩაწერა კლიენტს არ შეუძლია და არც უნდა შეეძლოს.
 *
 * ვენდორი დღემდე ვერ იგებდა, დაუმტკიცდა თუ უარი უთხრეს. მას პანელის ხელახლა
 * გახსნა უწევდა, ხოლო უარის მიზეზი, რომელიც ისედაც იწერებოდა, მხოლოდ მაშინ
 * უჩნდებოდა თვალში, თუ იმ გვერდზე თავისით შევიდოდა.
 *
 * რიგი შენარჩუნებულია: ჯერ სტატუსი, მერე ბრენდი, ბოლოს შეტყობინება. თუ
 * ბოლო ორიდან რომელიმე ჩავარდა, პროდუქტი მაინც დამტკიცებულია, რაც მთავარი
 * შედეგია.
 */
export async function moderateProduct(
  productId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  const snap = await ref.get();
  if (!snap.exists) throw new ModerationError("პროდუქტი ვერ მოიძებნა");

  const product = snap.data() as Product;
  if (action === "reject" && !reason?.trim()) {
    throw new ModerationError("უარის მიზეზი სავალდებულოა");
  }

  const now = Date.now();
  await ref.update(
    action === "approve"
      ? { status: "approved", updatedAt: now }
      : { status: "rejected", rejectionReason: reason!.trim(), updatedAt: now }
  );

  if (action === "approve") {
    await rememberBrand(product.brand, product.parentCategoryId);
  }

  await notify([
    {
      uid: product.vendorId,
      type: action === "approve" ? "product.approved" : "product.rejected",
      title:
        action === "approve" ? "პროდუქტი გამოქვეყნდა" : "პროდუქტს უარი ეთქვა",
      body:
        action === "approve"
          ? `„${product.name}" კატალოგშია და იყიდება.`
          : `„${product.name}": ${reason!.trim()}`,
      href: "/vendor/products",
    },
  ]);
}
