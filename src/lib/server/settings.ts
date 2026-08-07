import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { PlatformSettings } from "@/types";

export const SETTINGS_DOC_ID = "platform";

/** fallback, თუ დოკუმენტი ჯერ არ შექმნილა */
export const DEFAULT_SETTINGS: PlatformSettings = {
  defaultCommissionPercent: 10,
  defaultDeliveryFee: 5,
  maxDeliveryFee: 50,
  serviceSubscriptionPrice: 50,
  checkoutEnabled: true,
  updatedAt: 0,
};

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const snap = await adminDb
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOC_ID)
    .get();
  if (!snap.exists) return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<PlatformSettings>) };
}
