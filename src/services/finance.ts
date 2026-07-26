import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { PayoutRecord, Vendor } from "@/types";

/** გადარიცხვების ისტორია, ახლები პირველ ადგილას */
export async function getVendorPayouts(vendorId: string): Promise<PayoutRecord[]> {
  const snap = await getDocs(
    collection(db, COLLECTIONS.vendors, vendorId, COLLECTIONS.payouts)
  );
  return snap.docs
    .map((d) => ({ ...(d.data() as PayoutRecord), id: d.id }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getVendorProfile(vendorId: string): Promise<Vendor | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.vendors, vendorId));
  return snap.exists() ? ({ ...(snap.data() as Vendor), id: snap.id }) : null;
}
