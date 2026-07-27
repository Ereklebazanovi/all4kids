import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import type { AgeGroup, Category, Gender, Product } from "@/types";

/* შენიშვნა მომავლისთვის: თუ ადმინი ქვე-კატეგორიას სხვა მშობელზე გადაიტანს,
   უკვე შენახულ პროდუქტებს `parentCategoryId` ძველი დარჩება. ასეთი გადატანა
   იშვიათია, მაგრამ მისი გაკეთებისას backfill სკრიპტი ხელახლა უნდა გაიაროს. */

/** ფორმიდან მიღებული ველები */
export interface ProductInput {
  name: string;
  description: string;
  price: number;
  salePrice: number | null;
  images: string[];
  categoryId: string;
  stock: number;
  ageGroups: AgeGroup[];
  gender: Gender;
  brand?: string;
  tags?: string[];
}

/**
 * Firestore undefined-ს არ იღებს, ამიტომ არჩევითი ველები ყოველთვის ივსება.
 *
 * აქვე ივსება ფილტრაციის დუბლირებული ველები. ეს ერთადერთი ადგილია, სადაც
 * ისინი ითვლება: თუ პროდუქტი სხვა გზით ჩაიწერა, კატალოგში ის უბრალოდ
 * არ გამოჩნდება და ეს შეცდომა მდუმარეა, ამიტომ ყოველთვის აქ გაიარე.
 */
async function normalize(input: ProductInput) {
  // მშობელი კატეგორია ბაზიდან, რომ განყოფილებაზე ფილტრაცია ერთი ტოლობა იყოს
  const categorySnap = await getDoc(
    doc(db, COLLECTIONS.categories, input.categoryId)
  );
  const parentCategoryId = categorySnap.exists()
    ? ((categorySnap.data() as Category).parentId ?? null)
    : null;

  return {
    ...input,
    brand: input.brand?.trim() ?? "",
    tags: input.tags ?? [],
    parentCategoryId,
    effectivePrice: input.salePrice ?? input.price,
    inStock: input.stock > 0,
  };
}

export async function createProduct(
  vendorId: string,
  input: ProductInput
): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(collection(db, COLLECTIONS.products), {
    ...(await normalize(input)),
    vendorId,
    slug: makeSlug(input.name),
    status: "pending",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function updateProduct(
  productId: string,
  input: ProductInput
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.products, productId), {
    ...(await normalize(input)),
    updatedAt: Date.now(),
  });
}

export async function deleteProduct(productId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.products, productId));
}

export async function getProduct(productId: string): Promise<Product | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.products, productId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Product) : null;
}

/** ვენდორის ყველა პროდუქტი (ახლები პირველ ადგილას) */
export async function getVendorProducts(vendorId: string): Promise<Product[]> {
  const q = query(
    collection(db, COLLECTIONS.products),
    where("vendorId", "==", vendorId)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Product)
    .sort((a, b) => b.createdAt - a.createdAt);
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
    productIds.map((id) => getDoc(doc(db, COLLECTIONS.products, id)))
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

/** ორივე დონის კატეგორიები მითითებული ტიპისთვის */
export async function getCategories(kind: "product" | "service"): Promise<Category[]> {
  const q = query(collection(db, COLLECTIONS.categories), where("kind", "==", kind));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Category)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
