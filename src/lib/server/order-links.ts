import "server-only";

import { randomInt } from "node:crypto";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  ORDER_LINK_ALPHABET,
  ORDER_LINK_LENGTH,
  isOrderLinkCode,
} from "@/lib/order-link";
import type { Order } from "@/types";

/* ==========================================================================
   შეკვეთის პირადი ბმულის კოდი: შექმნა და ამოხსნა.

   `orderLinks/{code}` → `{ orderId }`. კოდი დოკუმენტის id-ა, ამიტომ
   ამოხსნა ერთი წაკითხვაა და ინდექსი არ სჭირდება. კოდი შეკვეთაზეც იწერება
   (`linkCode`), რომ მომდევნო შეტყობინებამ ახალი არ შექმნას.

   კოლექცია `firestore.rules`-ში დახურულია კითხვისთვისაც: კოდების სია
   ყველა შეკვეთის გასაღებების სიაა.
   ========================================================================== */

function newCode(): string {
  let code = "";
  for (let i = 0; i < ORDER_LINK_LENGTH; i++) {
    code += ORDER_LINK_ALPHABET[randomInt(ORDER_LINK_ALPHABET.length)];
  }
  return code;
}

/**
 * შეკვეთის კოდი: არსებული, ან ახლად შექმნილი.
 *
 * ზარმაცად იქმნება, პირველ შეტყობინებაზე და არა შეკვეთის შექმნისას:
 * გადაუხდელ შეკვეთას მყიდველთან არაფერი მიდის, ანუ კოდიც არ სჭირდება, და
 * ამ ცვლილებამდე შექმნილ შეკვეთებსაც შემდეგივე შეტყობინებით ეძლევათ.
 *
 * **არასდროს აგდებს.** ჩავარდნისას `null`-ს აბრუნებს და შეტყობინება ძველი
 * ფორმით მიდის (`/orders` და ბმულის გარეშე SMS): ბმულის ჩავარდნამ
 * მყიდველს ქვითარი არ უნდა წაართვას.
 *
 * @param known შეკვეთაზე უკვე წაკითხული კოდი, თუ გამომძახებელს აქვს
 */
export async function ensureOrderLink(
  orderId: string,
  known?: string | null
): Promise<string | null> {
  if (isOrderLinkCode(known)) return known;
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);

  try {
    return await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) return null;
      const existing = (snap.data() as Order).linkCode;
      if (isOrderLinkCode(existing)) return existing;

      /* დამთხვევა 10^14-ში ერთხელ თუ მოხდება, მაგრამ შეკვეთის ბმული სხვის
         შეკვეთაზე არასდროს უნდა მიდიოდეს, ამიტომ თავისუფლება მოწმდება.
         ყველა წაკითხვა ჩაწერამდეა, როგორც ტრანზაქცია ითხოვს. */
      for (let attempt = 0; attempt < 3; attempt++) {
        const code = newCode();
        const linkRef = adminDb.collection(COLLECTIONS.orderLinks).doc(code);
        if ((await tx.get(linkRef)).exists) continue;

        const now = Date.now();
        tx.set(linkRef, { orderId, createdAt: now });
        tx.update(orderRef, { linkCode: code, updatedAt: now });
        return code;
      }
      return null;
    });
  } catch (error) {
    console.error("ensureOrderLink failed", orderId, error);
    return null;
  }
}

/** კოდი შეკვეთის id-ად, ან `null`, თუ ასეთი კოდი არ არსებობს */
export async function resolveOrderLink(code: string): Promise<string | null> {
  // ფორმის შემოწმება ბაზამდე: ნაგავი წაკითხვად არ ჯდება
  if (!isOrderLinkCode(code)) return null;
  const snap = await adminDb.collection(COLLECTIONS.orderLinks).doc(code).get();
  const orderId = snap.exists ? (snap.data() as { orderId?: string }).orderId : null;
  return typeof orderId === "string" && orderId ? orderId : null;
}
