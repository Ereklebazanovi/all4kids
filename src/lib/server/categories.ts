import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { notify } from "@/lib/server/notify";
import { refreshCatalog } from "@/lib/server/cache";
import type { CategoryRequest } from "@/types";

export class CategoryRequestError extends Error {}

/**
 * კატეგორიის მოთხოვნის დახურვა.
 *
 * მოთხოვნა იმისთვის არსებობს, რომ ვენდორი ჩიხში არ დარჩეს: ტაქსონომიას
 * ადმინი მართავს, ვენდორს კი შეიძლება ისეთი ნივთი ჰქონდეს, რომლისთვისაც
 * კატეგორია ჯერ არ არსებობს. მაგრამ ლოდინი მხოლოდ მაშინაა გამართლებული,
 * თუ პასუხი მართლა მოვა. დღემდე სტატუსს ადმინის ბრაუზერი ცვლიდა და
 * ვენდორთან არაფერი ხდებოდა: ის ან ყოველდღე ამოწმებდა, ან ივიწყებდა და
 * ნივთს საერთოდ არ დებდა.
 *
 * უარის მიზეზი ცალკე ველად არ იწერება და შეტყობინების ტექსტშიც არ მიდის:
 * ამ ფორმას ის არასდროს ჰქონია. ვენდორს ეუბნება, რომ არჩეული სახელი არ
 * დაემატა, და გზას უჩვენებს, რომელიც მას არ აჩერებს.
 */
export async function resolveCategoryRequest(
  requestId: string,
  status: "approved" | "rejected"
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.categoryRequests).doc(requestId);
  const snap = await ref.get();
  if (!snap.exists) throw new CategoryRequestError("მოთხოვნა ვერ მოიძებნა");

  const request = snap.data() as CategoryRequest;
  await ref.update({ status });

  const where = request.kind === "service" ? "/vendor/services/new" : "/vendor/products/new";
  await notify([
    {
      uid: request.vendorId,
      type: "category.resolved",
      title:
        status === "approved" ? "კატეგორია დაემატა" : "კატეგორია არ დაემატა",
      body:
        status === "approved"
          ? `„${request.suggestedName}" უკვე სიაშია და ნივთის დამატებისას აირჩევთ.`
          : `„${request.suggestedName}" არ დაემატა. აირჩიეთ ყველაზე ახლო კატეგორია, დანარჩენს საძიებო სიტყვები შეავსებს.`,
      href: where,
    },
  ]);
}

export class CategoryError extends Error {}

/** პროდუქტებიც და სერვისებიც ამ კატეგორიის წაშლას ბლოკავს. */
export async function countCategoryUsage(ids: string[]): Promise<number> {
  let total = 0;
  for (let index = 0; index < ids.length; index += 30) {
    const chunk = ids.slice(index, index + 30);
    const counts = await Promise.all([COLLECTIONS.products, COLLECTIONS.services].map((name) =>
      adminDb.collection(name).where("categoryId", "in", chunk).count().get()
    ));
    total += counts.reduce((sum, snap) => sum + snap.data().count, 0);
  }
  return total;
}

/** მთელი ტოტი ერთ ტრანზაქციაში მოწმდება და იშლება. */
export async function deleteCategoryBranch(id: string) {
  const categories = adminDb.collection(COLLECTIONS.categories);
  await adminDb.runTransaction(async (tx) => {
    const [root, children] = await Promise.all([
      tx.get(categories.doc(id)), tx.get(categories.where("parentId", "==", id).limit(450)),
    ]);
    if (!root.exists) throw new CategoryError("კატეგორია აღარ არსებობს. განაახლეთ სია.");
    if (children.size === 450) throw new CategoryError("კატეგორიის ტოტი ძალიან დიდია. ჯერ ცალ-ცალკე წაშალეთ გამოუყენებელი ქვეკატეგორიები.");
    const docs = [root, ...children.docs];
    for (let index = 0; index < docs.length; index += 30) {
      const ids = docs.slice(index, index + 30).map((snap) => snap.id);
      const usage = await Promise.all([COLLECTIONS.products, COLLECTIONS.services].map((name) =>
        tx.get(adminDb.collection(name).where("categoryId", "in", ids).limit(1))
      ));
      if (usage.some((snap) => !snap.empty)) throw new CategoryError("კატეგორია გამოიყენება. ჯერ გადაიტანეთ პროდუქტები და სერვისები სხვა კატეგორიაში.");
    }
    for (const snap of docs) tx.delete(snap.ref);
  });
  refreshCatalog();
}
