import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import { buildSearchTokens } from "@/lib/search-tokens.mjs";
import { canonicalBrand } from "@/services/catalog-facets";
import { PANEL_LIMIT } from "@/lib/panel-limits";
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
  /** კომერციული გარანტია თვეებში. null → ვენდორს გარანტია არ აქვს */
  warrantyMonths?: number | null;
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
  const category = categorySnap.exists()
    ? (categorySnap.data() as Category)
    : null;
  const parentCategoryId = category?.parentId ?? null;

  /* ბრენდი ცნობილ დაწერილობაზე მოდის: „nike" ჩაიწერება როგორც „Nike", თუ
     ასეთი უკვე არსებობს. ერთი დოკუმენტის წაკითხვა შენახვისას, სამაგიეროდ
     ფილტრში ერთი ბრენდი ხუთ ვარიანტად არ იშლება. */
  const brand = await canonicalBrand(input.brand);
  const tags = input.tags ?? [];

  return {
    ...input,
    brand,
    tags,
    warrantyMonths: input.warrantyMonths ?? null,
    parentCategoryId,
    effectivePrice: input.salePrice ?? input.price,
    inStock: input.stock > 0,
    /* საძიებო პრეფიქსები. კატეგორიის სახელიც შედის, რომ „სათამაშო"
       განყოფილების ნივთებს პოულობდეს მაშინაც, როცა ეს სიტყვა თვით
       პროდუქტის სახელში არ წერია. */
    searchTokens: buildSearchTokens({
      name: input.name,
      brand,
      tags,
      categoryName: category?.name,
    }),
    // ფორმის შენახვა ვენდორის მიერ მარაგის დადასტურებაა
    stockUpdatedAt: Date.now(),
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

/**
 * ის ველები, რომელთა შეცვლაც დამტკიცებულ პროდუქტს მოდერაციაზე აბრუნებს.
 *
 * სახელი, აღწერა და ფოტოები არის ზუსტად ის, რასაც ადმინი ამოწმებს
 * დამტკიცებისას. მათი შეცვლა ნიშნავს, რომ დამტკიცებული აღარაა ის, რაც
 * ეკრანზე დგას: ვენდორს შეეძლო სუფთა ნივთი გაეტანა მოდერაციაში და შემდეგ
 * სულ სხვა რამედ ექცია.
 *
 * ფასი და მარაგი განზრახ არ ითვლება. ისინი ყოველდღიურად იცვლება და ყოველი
 * ფასდაკლება რომ მოდერაციაზე აბრუნებდეს, ვენდორი ფასს ვეღარ მართავდა.
 */
function contentChanged(before: Product, after: ProductInput): boolean {
  return (
    before.name !== after.name ||
    before.description !== after.description ||
    before.images.length !== after.images.length ||
    before.images.some((image, index) => image !== after.images[index])
  );
}

/**
 * პროდუქტის შენახვა.
 *
 * აბრუნებს `true`-ს, თუ ცვლილება პროდუქტი ხელახლა მოდერაციაზე გაუშვა.
 * იმავე წესს `firestore.rules` დამოუკიდებლად ამოწმებს: ეს ფუნქცია
 * მოხერხებულობაა, წესები კი რეალური ბარიერი.
 */
export async function updateProduct(
  productId: string,
  input: ProductInput
): Promise<boolean> {
  const ref = doc(db, COLLECTIONS.products, productId);
  const snap = await getDoc(ref);
  const before = snap.exists() ? (snap.data() as Product) : null;

  const backToModeration =
    before?.status === "approved" && contentChanged(before, input);

  await updateDoc(ref, {
    ...(await normalize(input)),
    ...(backToModeration
      ? // ძველი უარყოფის მიზეზი ახალ განხილვას არ უნდა ერეოდეს
        { status: "pending", rejectionReason: deleteField() }
      : {}),
    updatedAt: Date.now(),
  });

  return backToModeration;
}

export async function deleteProduct(productId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.products, productId));
}

export async function getProduct(productId: string): Promise<Product | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.products, productId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Product) : null;
}

/**
 * მარაგის სწრაფი შეცვლა პროდუქტების სიიდან.
 *
 * ცალკე ფუნქციაა და არა `updateProduct`, ორი მიზეზით. პირველი: მთელი
 * ფორმის ჩატვირთვა ერთი რიცხვისთვის შვიდნაბიჯიანი პროცესია და ვენდორი მას
 * უბრალოდ არ გააკეთებს. მეორე: `inStock` მარაგთან ერთად უნდა მოძრაობდეს,
 * თორემ ამოწურული ნივთი კატალოგში „მარაგშია" ფილტრში რჩება.
 *
 * `stockUpdatedAt` მხოლოდ აქ და ფორმაში ივსება: ის ნიშნავს „ვენდორმა
 * დაადასტურა", ხოლო გაყიდვით შეცვლილი მარაგი დადასტურება არ არის.
 */
export async function setStock(
  productId: string,
  stock: number
): Promise<void> {
  const value = Math.max(0, Math.floor(stock));
  const now = Date.now();
  await updateDoc(doc(db, COLLECTIONS.products, productId), {
    stock: value,
    inStock: value > 0,
    stockUpdatedAt: now,
    updatedAt: now,
  });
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
  const snap = await getDocs(q);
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
