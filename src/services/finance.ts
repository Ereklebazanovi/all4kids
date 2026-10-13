import type { User as FirebaseUser } from "firebase/auth";
import { collection, doc, getDocFromServer as getDoc, getDocsFromServer as getDocs, query, orderBy, limit, startAfter, type QueryDocumentSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { PayoutRecord, Vendor } from "@/types";

/** გადარიცხვების ისტორია, ახლები პირველ ადგილას */
export type PayoutCursor = QueryDocumentSnapshot | null;
export async function getVendorPayouts(vendorId: string, after?: QueryDocumentSnapshot): Promise<{ payouts: PayoutRecord[]; cursor: PayoutCursor }> {
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.vendors, vendorId, COLLECTIONS.payouts), orderBy("createdAt", "desc"), ...(after ? [startAfter(after)] : []), limit(20))
  );
  return { payouts: snap.docs.map((d) => ({ ...(d.data() as PayoutRecord), id: d.id })), cursor: snap.size === 20 ? snap.docs.at(-1)! : null };
}

/** რაც ვენდორს შემდეგ გადაერიცხება, ადმინის სიის წესით */
export interface VendorPayoutSummary {
  matured: number;
  debt: number;
  debtApplied: number;
  nextPayout: number;
  debtLeft: number;
  maturing: number;
  totalSales: number;
  totalCommission: number;
  totalPaidOut: number;
  payoutCount: number;
}

/**
 * სერვერიდან და არა Firestore-დან: ეს ციფრი ზუსტად იმ ფუნქციით ითვლება,
 * რითაც ადმინის გადარიცხვების სია, რომ ვენდორმა და ადმინმა ერთი და იგივე
 * დაინახონ.
 */
export async function getVendorPayoutSummary(
  user: FirebaseUser
): Promise<VendorPayoutSummary> {
  const token = await user.getIdToken();
  const response = await fetch("/api/vendor/payout-summary", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "ფინანსები ვერ ჩაიტვირთა. განაახლეთ გვერდი.");
  }
  return data as VendorPayoutSummary;
}

export async function getVendorProfile(vendorId: string): Promise<Vendor | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.vendors, vendorId));
  return snap.exists() ? ({ ...(snap.data() as Vendor), id: snap.id }) : null;
}
