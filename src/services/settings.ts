import { doc, getDocFromServer, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { PlatformSettings } from "@/types";

const SETTINGS_DOC_ID = "platform";

export const DEFAULT_SETTINGS: PlatformSettings = {
  defaultCommissionPercent: 10,
  defaultDeliveryFee: 5,
  maxDeliveryFee: 50,
  serviceSubscriptionPrice: 50,
  checkoutEnabled: true,
  updatedAt: 0,
};

export async function getSettings(): Promise<PlatformSettings> {
  const snap = await getDocFromServer(doc(db, COLLECTIONS.settings, SETTINGS_DOC_ID));
  if (!snap.exists()) return DEFAULT_SETTINGS;
  return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<PlatformSettings>) };
}

export async function saveSettings(
  values: Omit<PlatformSettings, "updatedAt">
): Promise<void> {
  await setDoc(doc(db, COLLECTIONS.settings, SETTINGS_DOC_ID), {
    ...values,
    updatedAt: Date.now(),
  });
}
