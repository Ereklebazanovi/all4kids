import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { User } from "@/types";

/** სერვერზე როლის შემოწმება, UI-ს შემოწმებას არ ვენდობით */
export async function isSuperAdmin(uid: string): Promise<boolean> {
  const snap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  return snap.exists && (snap.data() as User).role === "superadmin";
}

/**
 * ადმინის დოკუმენტი, თუ ის მართლა ადმინია.
 *
 * `isSuperAdmin`-ის გვერდით არსებობს იმ მარშრუტებისთვის, რომლებსაც უფლების
 * გარდა **სახელიც** სჭირდება: ბლოგის სტატიაზე ავტორი წერია. ორი გამოძახება
 * (`isSuperAdmin` და მერე იმავე დოკუმენტის წაკითხვა) ერთი და იმავე ჩანაწერს
 * ორჯერ კითხულობდა, ხოლო ბრაუზერიდან მოსული სახელისთვის დაჯერება ნიშნავს,
 * რომ ავტორის ველს მოთხოვნის ტანი კარნახობს.
 */
export async function getSuperAdmin(uid: string): Promise<User | null> {
  const snap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  if (!snap.exists) return null;
  const user = snap.data() as User;
  return user.role === "superadmin" ? user : null;
}
