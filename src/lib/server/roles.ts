import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { User } from "@/types";

/** სერვერზე როლის შემოწმება, UI-ს შემოწმებას არ ვენდობით */
export async function isSuperAdmin(uid: string): Promise<boolean> {
  const snap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  return snap.exists && (snap.data() as User).role === "superadmin";
}
