import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { ListingContent, ProductInput, ProductUpdateResult } from "@/lib/listing-input";
import type { Product } from "@/types";

export type { ProductInput };

/* ==========================================================================
   შენახვა აქ აღარ არის და ეს განზრახაა.

   პროდუქტს სერვერი წერს (`/api/vendor/products`), რადგან შენახვის მომენტში
   ადმინს შეტყობინება უნდა მიუვიდეს, სხვისთვის შეტყობინების ჩაწერა კი
   ბრაუზერს არ შეუძლია და არც უნდა შეეძლოს. იმავე გადასვლამ სამი სხვა რამეც
   გაასწორა: მზაობის შემოწმება ნამდვილ ბარიერად იქცა, სტატუსსა და `vendorId`-ს
   ახლა სერვერი წერს, ხოლო ფილტრაციის დუბლირებულ ველებს ერთი ავტორი დარჩა.

   კლიენტს რჩება წაკითხვა და წაშლა. მარაგის სწრაფი შეცვლაც სერვერზე
   გადავიდა (`setStock`), რადგან ბრაუზერი მას ძველი ეკრანიდან ითვლიდა.

   შენიშვნა მომავლისთვის: თუ ადმინი ქვე-კატეგორიას სხვა მშობელზე გადაიტანს,
   უკვე შენახულ პროდუქტებს `parentCategoryId` ძველი დარჩება. ასეთი გადატანა
   იშვიათია, მაგრამ მისი გაკეთებისას backfill სკრიპტი ხელახლა უნდა გაიაროს.
   ========================================================================== */

async function save(path: string, input: ProductInput) {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "პროდუქტის შენახვა ვერ მოხერხდა");
  }
  return data as { id?: string } & ProductUpdateResult;
}

/** ახალი პროდუქტი. მაღაზია ტოკენიდან იკითხება, ამიტომ `vendorId` არ მიდის. */
export async function createProduct(input: ProductInput): Promise<string> {
  const data = await save("/api/vendor/products", input);
  return data.id ?? "";
}

/**
 * პროდუქტის შენახვა.
 *
 * აბრუნებს ჩაწერილ მარაგს და იმას, რა ბედი ეწია შიგთავსს: ელოდება თუ არა
 * შემოწმებას. გადაწყვეტილებას სერვერი იღებს: მას ხელთ აქვს ის, რაც ბაზაში ეწერა.
 */
export async function updateProduct(
  productId: string,
  input: ProductInput
): Promise<ProductUpdateResult> {
  const data = await save(`/api/vendor/products/${productId}`, input);
  return {
    backToModeration: data.backToModeration === true,
    changesPending: data.changesPending === true,
    stock: data.stock,
  };
}

/**
 * შემოწმების მომლოდინე ცვლილება, ან `null`.
 *
 * რედაქტირების ფორმა ამით იხსნება და არა საიტის ვერსიით, თორემ ფასის
 * შესწორება მომლოდინე ცვლილებას ჩუმად წაშლიდა. ცვლილებების კოლექცია
 * ბრაუზერისთვის დახურულია, ამიტომ წაკითხვა სერვერის გავლითაა.
 */
export async function getProductChanges(id: string): Promise<ListingContent | null> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(`/api/vendor/products/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "ცვლილება ვერ ჩაიტვირთა. განაახლეთ გვერდი.");
  return (data.changes as ListingContent | null) ?? null;
}

export async function deleteProduct(productId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.products, productId));
}

export async function getProduct(productId: string): Promise<Product | null> {
  const snap = await getDocFromServer(doc(db, COLLECTIONS.products, productId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Product) : null;
}

/**
 * მარაგის სწრაფი შეცვლა პროდუქტების სიიდან.
 *
 * ცალკე ფუნქციაა და არა `updateProduct`: მთელი ფორმის ჩატვირთვა ერთი
 * რიცხვისთვის შვიდნაბიჯიანი პროცესია და ვენდორი მას უბრალოდ არ გააკეთებს.
 *
 * იგზავნება ცვლილება (`delta`) და არა საბოლოო რიცხვი: ეკრანი შეიძლება
 * ძველი იყოს, და ამასობაში გაყიდული ცალი „+1"-ს მარაგში არ უნდა
 * დაებრუნებინა. `{ set: 0 }` „ამოიწურა"-ა. აბრუნებს ბაზის ახალ მარაგს.
 */
export async function setStock(
  productId: string,
  change: { delta: number } | { set: 0 }
): Promise<number> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(`/api/vendor/products/${productId}/stock`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(change),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.stock !== "number") {
    throw new Error(data.error ?? "მარაგი ვერ შეიცვალა. სცადეთ ხელახლა.");
  }
  return data.stock;
}

/** ვენდორის ყველა პროდუქტი (ახლები პირველ ადგილას) */
/**
 * ვენდორის პროდუქტები, ახლებით.
 *
 * დალაგებაც და ჭერიც ბაზის მხარესაა. ადრე იკითხებოდა ყველა და დალაგება
 * კოდში ხდებოდა: სანამ ვენდორს ოცი ნივთი აქვს, ეს ერთი და იგივეა, ხოლო
 * ათასზე ეს ათასი წაკითხვაა პანელის ყოველ გახსნაზე.
 *
 * ინდექსი უკვე არსებობს (`vendorId`, `createdAt`), ახალი არ სჭირდება.
 */
export async function getVendorProducts(vendorId: string): Promise<Product[]> {
  const q = query(
    collection(db, COLLECTIONS.products),
    where("vendorId", "==", vendorId),
    orderBy("createdAt", "desc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocsFromServer(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Product);
}

/** კალათის ერთეულის მიმდინარე მდგომარეობა ბაზაში */
export interface CartProductState {
  /** ხელმისაწვდომი მარაგი. თუ პროდუქტი აღარ იყიდება, ყოველთვის 0 */
  stock: number;
  /**
   * იყიდება თუ არა: არსებობს და გამოქვეყნებულია.
   *
   * ეს ორი მიზეზი ადრე ერთმანეთში ირეოდა და ორივე „ამოიწურა"-დ ითარგმნებოდა.
   * მყიდველისთვის კი სხვადასხვა ამბავია: ამოწურული ნივთი შეიძლება მალე
   * დაბრუნდეს, მოხსნილი კი არა, და ტყუილად ელოდება.
   */
  onSale: boolean;
}

/** კალათის პროდუქტების მიმდინარე მდგომარეობა */
export async function getProductsStock(
  productIds: string[]
): Promise<Map<string, CartProductState>> {
  const snaps = await Promise.all(
    productIds.map((id) => getDocFromServer(doc(db, COLLECTIONS.products, id)))
  );
  const result = new Map<string, CartProductState>();
  snaps.forEach((snap) => {
    if (!snap.exists()) {
      result.set(snap.id, { stock: 0, onSale: false });
      return;
    }
    const data = snap.data() as Product;
    const onSale = data.status === "approved";
    result.set(snap.id, { stock: onSale ? data.stock : 0, onSale });
  });
  return result;
}
