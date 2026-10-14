import {
  collection, doc, getCountFromServer, getDocFromServer, getDocsFromServer, limit, orderBy,
  query, startAfter, where, type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { getVendor } from "@/services/admin";
import type { Product, Service } from "@/types";

export type ListingKind = "products" | "services";
export const LISTING_STATUSES = ["pending", "approved", "rejected", "suspended"] as const;
export type ListingStatus = typeof LISTING_STATUSES[number];
export type ListingCounts = Record<ListingStatus, number>;
export type ListingRow = (Product | Service) & { vendorName: string; categoryName: string };
export const LISTING_PAGE_SIZE = 20;

function listingQuery(kind: ListingKind, status: ListingStatus, vendorId: string) {
  return query(collection(db, kind), where("status", "==", status),
    ...(vendorId ? [where("vendorId", "==", vendorId)] : []));
}

export async function getAdminListingCounts(kind: ListingKind, vendorId = ""): Promise<ListingCounts> {
  const counts = await Promise.all(LISTING_STATUSES.map(async (status) =>
    [status, (await getCountFromServer(listingQuery(kind, status, vendorId))).data().count] as const));
  return Object.fromEntries(counts) as ListingCounts;
}

export async function getAdminListingPage(
  kind: ListingKind, status: ListingStatus, vendorId = "", cursor?: QueryDocumentSnapshot | null,
) {
  const snap = await getDocsFromServer(query(
    listingQuery(kind, status, vendorId),
    orderBy("createdAt", status === "pending" ? "asc" : "desc"),
    ...(cursor ? [startAfter(cursor)] : []), limit(LISTING_PAGE_SIZE),
  ));
  const listings = snap.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Product | Service);
  /* მხოლოდ ამ გვერდის მაღაზიები, თითოეული ერთხელ. */
  const [vendors, categories] = await Promise.all([
    Promise.all([...new Set(listings.map(item => item.vendorId))].map(getVendor)),
    status === "pending"
      ? Promise.all([...new Set(listings.map(item => item.categoryId))].map(id => getDocFromServer(doc(db, "categories", id))))
      : Promise.resolve([]),
  ]);
  const names = new Map(vendors.filter(vendor => vendor !== null).map(vendor => [vendor.id, vendor.businessName]));
  const categoryNames = new Map(categories.filter(category => category.exists()).map(category => [category.id, String(category.data().name)]));
  return {
    rows: listings.map(item => ({ ...item, vendorName: names.get(item.vendorId) ?? "მაღაზია აღარ არსებობს",
      categoryName: categoryNames.get(item.categoryId) ?? "კატეგორია აღარ არსებობს" })),
    cursor: snap.docs.at(-1) ?? null,
    hasMore: snap.size === LISTING_PAGE_SIZE,
  };
}

export async function getAdminShopOptions(cursor?: QueryDocumentSnapshot | null) {
  const snap = await getDocsFromServer(query(collection(db, "vendors"), orderBy("createdAt", "desc"),
    ...(cursor ? [startAfter(cursor)] : []), limit(LISTING_PAGE_SIZE)));
  return {
    rows: snap.docs.map(doc => ({ id: doc.id, name: String(doc.data().businessName ?? "უსახელო მაღაზია") })),
    cursor: snap.docs.at(-1) ?? null,
    hasMore: snap.size === LISTING_PAGE_SIZE,
  };
}
