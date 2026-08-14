import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { notify } from "@/lib/server/notify";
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
          : `„${request.suggestedName}" არ დაემატა. აირჩიეთ ყველაზე ახლო კატეგორია, დანარჩენს საძიებო სიტყვები გადაფარავს.`,
      href: where,
    },
  ]);
}
