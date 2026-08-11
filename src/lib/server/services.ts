import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { notify } from "@/lib/server/notify";
import type { Service } from "@/types";

export class ServiceModerationError extends Error {}

/**
 * სერვისის მოდერაცია.
 *
 * პროდუქტის `moderateProduct`-ის სარკეა და იმავე მიზეზით ცხოვრობს სერვერზე:
 * ვენდორს უნდა შეატყობინოს, ხოლო სხვისთვის შეტყობინების ჩაწერა კლიენტს არ
 * შეუძლია და არც უნდა შეეძლოს.
 *
 * ბრენდის ჩაწერა აქ არ არის: ბრენდი სერვისს არ აქვს, ფილტრი ქალაქზე და
 * ასაკზე დგას, ორივე კი თვით დოკუმენტზე წერია და ცალკე სიას არ საჭიროებს.
 */
export async function moderateService(
  serviceId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.services).doc(serviceId);
  const snap = await ref.get();
  if (!snap.exists) throw new ServiceModerationError("სერვისი ვერ მოიძებნა");

  const service = snap.data() as Service;
  if (action === "reject" && !reason?.trim()) {
    throw new ServiceModerationError("უარის მიზეზი სავალდებულოა");
  }

  const now = Date.now();
  await ref.update(
    action === "approve"
      ? { status: "approved", updatedAt: now }
      : { status: "rejected", rejectionReason: reason!.trim(), updatedAt: now }
  );

  await notify([
    {
      uid: service.vendorId,
      type: action === "approve" ? "service.approved" : "service.rejected",
      title: action === "approve" ? "სერვისი გამოქვეყნდა" : "სერვისს უარი ეთქვა",
      body:
        action === "approve"
          ? `„${service.name}" საიტზეა და ჯავშნის მოთხოვნებს იღებს.`
          : `„${service.name}": ${reason!.trim()}`,
      href: "/vendor/services",
    },
  ]);
}
