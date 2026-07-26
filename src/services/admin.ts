import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { Product, Vendor, VendorStatus } from "@/types";

/** ყველა ვენდორი, pending-ები პირველ ადგილას */
export async function getAllVendors(): Promise<Vendor[]> {
  const snap = await getDocs(collection(db, COLLECTIONS.vendors));
  const order: Record<VendorStatus, number> = {
    pending: 0,
    approved: 1,
    suspended: 2,
    rejected: 3,
  };
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Vendor)
    .sort((a, b) => order[a.status] - order[b.status] || b.createdAt - a.createdAt);
}

/**
 * დამტკიცება, ატომურად: ვენდორის სტატუსი + მფლობელის როლი ერთდროულად იცვლება,
 * რომ შუალედური მდგომარეობა არ დარჩეს
 */
export async function approveVendor(vendorId: string, ownerUid: string): Promise<void> {
  const now = Date.now();
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.vendors, vendorId), {
    status: "approved",
    updatedAt: now,
  });
  batch.update(doc(db, COLLECTIONS.users, ownerUid), {
    role: "vendor",
    updatedAt: now,
  });
  await batch.commit();
}

export async function setVendorStatus(
  vendorId: string,
  status: Exclude<VendorStatus, "approved">
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.vendors, vendorId), {
    status,
    updatedAt: Date.now(),
  });
}

/** მოდერაციის რიგი */
export async function getPendingProducts(): Promise<Product[]> {
  const q = query(
    collection(db, COLLECTIONS.products),
    where("status", "==", "pending")
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Product)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function approveProduct(productId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.products, productId), {
    status: "approved",
    updatedAt: Date.now(),
  });
}

export async function rejectProduct(productId: string, reason: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.products, productId), {
    status: "rejected",
    rejectionReason: reason,
    updatedAt: Date.now(),
  });
}

export async function getVendor(vendorId: string): Promise<Vendor | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.vendors, vendorId));
  return snap.exists() ? ({ ...snap.data(), id: snap.id } as Vendor) : null;
}
