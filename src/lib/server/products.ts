import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { CATALOG_FACETS_DOC } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import { buildSearchTokens } from "@/lib/search-tokens.mjs";
import { isProductOnSale } from "@/lib/product-sale.mjs";
import { GENDERS } from "@/lib/taxonomy";
import type { ProductInput } from "@/lib/listing-input";
import {
  ListingError,
  approvedVendor,
  listingAgeGroups,
  listingCategory,
  listingDescription,
  listingImages,
  listingName,
  listingSafetyWarning,
  listingTags,
  notifyModerationQueue,
  sellingVendor,
} from "@/lib/server/listings";
import { refreshCatalog } from "@/lib/server/cache";
import { notify } from "@/lib/server/notify";
import type { Category, Gender, Product } from "@/types";

export class ModerationError extends Error {}

/**
 * ბრენდის დამატება ფილტრის სიაში, სერვერიდან.
 *
 * იგივე ლოგიკა, რაც `services/catalog-facets.ts`-ში, ოღონდ Admin SDK-ით:
 * მოდერაცია API-ზე გადმოვიდა და კლიენტის ფუნქცია იქ ვერ გამოიძახება.
 * `arrayUnion` და `set(merge)` აქაც იმავე მიზეზით: ორი ადმინის ერთდროული
 * დამტკიცება ერთმანეთს არ უნდა გადააფაროს, სუფთა ბაზაზე კი დოკუმენტი ჯერ
 * არ არსებობს.
 */
async function rememberBrand(
  brand: string | undefined,
  parentCategoryId: string | null | undefined
): Promise<void> {
  const clean = brand?.trim();
  if (!clean) return;

  await adminDb
    .collection(COLLECTIONS.settings)
    .doc(CATALOG_FACETS_DOC)
    .set(
      {
        brands: FieldValue.arrayUnion(clean),
        ...(parentCategoryId
          ? {
              brandsByParent: {
                [parentCategoryId]: FieldValue.arrayUnion(clean),
              },
            }
          : {}),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
}

/**
 * პროდუქტის მოდერაცია.
 *
 * ადრე ეს ადმინის ბრაუზერიდან პირდაპირ Firestore-ში იწერებოდა. სერვერზე
 * გადმოვიდა ერთი მიზეზით: ვენდორს უნდა შეატყობინოს. სხვისთვის შეტყობინების
 * ჩაწერა კლიენტს არ შეუძლია და არც უნდა შეეძლოს.
 *
 * ვენდორი დღემდე ვერ იგებდა, დაუმტკიცდა თუ უარი უთხრეს. მას პანელის ხელახლა
 * გახსნა უწევდა, ხოლო უარის მიზეზი, რომელიც ისედაც იწერებოდა, მხოლოდ მაშინ
 * უჩნდებოდა თვალში, თუ იმ გვერდზე თავისით შევიდოდა.
 *
 * რიგი შენარჩუნებულია: ჯერ სტატუსი, მერე ბრენდი, ბოლოს შეტყობინება. თუ
 * ბოლო ორიდან რომელიმე ჩავარდა, პროდუქტი მაინც დამტკიცებულია, რაც მთავარი
 * შედეგია.
 */
export async function moderateProduct(
  productId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  if (action === "reject" && !reason?.trim()) {
    throw new ModerationError("უარის მიზეზი სავალდებულოა");
  }

  const now = Date.now();
  // ნიშნული იმავე ფასიდან ივსება, რომელიც დამტკიცების მომენტში ბაზაშია.
  const product = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ModerationError("პროდუქტი ვერ მოიძებნა");
    const current = snap.data() as Product;
    tx.update(ref, action === "approve"
      ? { status: "approved", updatedAt: now, onSale: isProductOnSale(current) }
      : { status: "rejected", rejectionReason: reason!.trim(), updatedAt: now });
    return current;
  });

  if (action === "approve") {
    await rememberBrand(product.brand, product.parentCategoryId);
  }

  /* კატალოგი მაშინვე უნდა შეიცვალოს. დამტკიცების შემდეგ ადმინი ნივთს
     საიტზე ეძებს და თუ ის ხუთ წუთს არ ჩანს, დამტკიცება გატეხილად
     გამოიყურება. უარყოფაზეც იგივე: ნივთი მაშინვე უნდა გაქრეს. */
  refreshCatalog();

  await notify([
    {
      uid: product.vendorId,
      type: action === "approve" ? "product.approved" : "product.rejected",
      title:
        action === "approve" ? "პროდუქტი გამოქვეყნდა" : "პროდუქტს უარი ეთქვა",
      body:
        action === "approve"
          ? `„${product.name}" კატალოგშია და იყიდება.`
          : `„${product.name}": ${reason!.trim()}`,
      href: "/vendor/products",
    },
  ]);
}

/* ==========================================================================
   პროდუქტის შენახვა.

   ადრე პროდუქტს ბრაუზერი წერდა პირდაპირ Firestore-ში. შედეგი ისეთი იყო,
   რომ ვენდორი ნივთს მოდერაციაზე აგზავნიდა და ადმინთან არაფერი ხდებოდა:
   სერვერზე მომენტი, სადაც შეტყობინება დაიწერებოდა, უბრალოდ არ არსებობდა.
   ნივთი რიგში იდგა მანამ, სანამ ადმინი პანელს შემთხვევით არ გახსნიდა.

   მეორე მოგება: მზაობის შემოწმება ნამდვილი ბარიერი გახდა. `ReadinessGate`
   ფორმას არ ხატავდა, მაგრამ ეს ინტერფეისია და მისი გვერდის ავლა ერთი
   მოთხოვნაა.

   მესამე: ფასს, სტატუსსა და `vendorId`-ს ახლა სერვერი წერს. ვენდორს
   მოთხოვნაში `status: "approved"` ვეღარ შემოაპარებია.
   ========================================================================== */

const MAX_BRAND = 60;
const GENDER_VALUES = new Set<string>(GENDERS.map((item) => item.value));

/**
 * ბრენდის ერთ დაწერილობაზე მოყვანა, სერვერიდან.
 *
 * იგივე წესია, რაც `services/catalog-facets.ts`-ში წერია: „nike" ჩაიწერება
 * როგორც „Nike", თუ ასეთი უკვე ცნობილია. ეს ერთი დოკუმენტის წაკითხვაა
 * შენახვისას, სამაგიეროდ ფილტრში ერთი ბრენდი ხუთ ვარიანტად არ იშლება.
 */
async function canonicalBrand(brand: unknown): Promise<string> {
  const clean =
    typeof brand === "string" ? brand.trim().replace(/\s+/g, " ").slice(0, MAX_BRAND) : "";
  if (!clean) return "";

  const snap = await adminDb
    .collection(COLLECTIONS.settings)
    .doc(CATALOG_FACETS_DOC)
    .get();
  const known = (snap.data()?.brands as string[] | undefined) ?? [];
  const match = known.find((item) => item.toLowerCase() === clean.toLowerCase());
  return match ?? clean;
}

/**
 * მოთხოვნის სხეული პროდუქტის ველებად.
 *
 * ფორმა იმავეს ამოწმებს, მაგრამ ფორმა თავაზიანობაა: ის შეცდომას მაშინვე
 * აჩვენებს, ეს კი წესს იცავს. ტექსტები განზრახ იმეორებს ფორმის ფორმულირებას,
 * რომ ვენდორმა ორ სხვადასხვა ადგილას ერთი და იგივე შეცდომა ორნაირად არ
 * წაიკითხოს.
 */
function productInput(body: unknown): ProductInput {
  const data = (body ?? {}) as Record<string, unknown>;

  const price = Number(data.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new ListingError("მიუთითეთ ფასი ნულზე მეტი");
  }

  const salePrice = data.salePrice === null || data.salePrice === undefined
    ? null
    : Number(data.salePrice);
  if (
    salePrice !== null &&
    (!Number.isFinite(salePrice) || salePrice <= 0 || salePrice >= price)
  ) {
    throw new ListingError("ფასდაკლებული ფასი ძირითად ფასზე ნაკლები უნდა იყოს");
  }

  const stock = Number(data.stock);
  if (!Number.isInteger(stock) || stock < 0) {
    throw new ListingError("მარაგი მთელი რიცხვი უნდა იყოს");
  }

  const warrantyMonths =
    data.warrantyMonths === null || data.warrantyMonths === undefined
      ? null
      : Number(data.warrantyMonths);
  /* გარანტიის ვადა პროდუქტის გვერდზე დაპირებად იქცევა, ამიტომ ის ან სუფთა
     მთელი რიცხვია, ან საერთოდ არ არსებობს. */
  if (
    warrantyMonths !== null &&
    (!Number.isInteger(warrantyMonths) ||
      warrantyMonths < 1 ||
      warrantyMonths > 120)
  ) {
    throw new ListingError("გარანტია მთელი რიცხვი უნდა იყოს, 1-დან 120 თვემდე");
  }

  const gender = data.gender;
  if (typeof gender !== "string" || !GENDER_VALUES.has(gender)) {
    throw new ListingError("აირჩიეთ, ვისთვისაა პროდუქტი");
  }

  return {
    name: listingName(data.name),
    description: listingDescription(data.description),
    price,
    salePrice,
    stock,
    images: listingImages(data.images),
    categoryId: typeof data.categoryId === "string" ? data.categoryId.trim() : "",
    ageGroups: listingAgeGroups(data.ageGroups),
    gender: gender as Gender,
    warrantyMonths,
    safetyWarning: listingSafetyWarning(data.safetyWarning),
    brand: typeof data.brand === "string" ? data.brand : undefined,
    tags: listingTags(data.tags),
  };
}

/**
 * ფილტრაციის დუბლირებული ველები.
 *
 * ეს ერთადერთი ადგილია, სადაც ისინი ითვლება. თუ პროდუქტი სხვა გზით ჩაიწერა,
 * კატალოგში ის უბრალოდ არ გამოჩნდება და ეს შეცდომა მდუმარეა.
 */
async function productFields(input: ProductInput, category: Category) {
  const brand = await canonicalBrand(input.brand);
  const tags = input.tags ?? [];

  return {
    ...input,
    brand,
    tags,
    warrantyMonths: input.warrantyMonths ?? null,
    safetyWarning: input.safetyWarning ?? "",
    parentCategoryId: category.parentId,
    effectivePrice: input.salePrice ?? input.price,
    onSale: isProductOnSale(input),
    inStock: input.stock > 0,
    /* კატეგორიის სახელიც შედის, რომ „სათამაშო" განყოფილების ნივთებს
       პოულობდეს მაშინაც, როცა ეს სიტყვა თვით სახელში არ წერია. */
    searchTokens: buildSearchTokens({
      name: input.name,
      brand,
      tags,
      categoryName: category.name,
    }),
    // ფორმის შენახვა ვენდორის მიერ მარაგის დადასტურებაა
    stockUpdatedAt: Date.now(),
  };
}

/** ახალი პროდუქტი. აბრუნებს ჩაწერილი დოკუმენტის id-ს. */
export async function createVendorProduct(
  uid: string,
  body: unknown
): Promise<string> {
  const input = productInput(body);
  const [vendor, category] = await Promise.all([
    sellingVendor(uid, "product"),
    listingCategory(input.categoryId, "product"),
  ]);

  const now = Date.now();
  const ref = await adminDb.collection(COLLECTIONS.products).add({
    ...(await productFields(input, category)),
    vendorId: uid,
    slug: makeSlug(input.name),
    status: "pending",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });

  await notifyModerationQueue({
    type: "product.submitted",
    title: "ახალი პროდუქტი მოდერაციაზე",
    body: `${vendor.businessName}: „${input.name}" ელოდება შემოწმებას.`,
    href: "/admin/products",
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
    /* უსაფრთხოების გაფრთხილება სწორედ ის ველია, რომელსაც ეს ფუნქცია
       იცავს. დამტკიცების შემდეგ მისი თავისუფლად შეცვლა ნიშნავდა, რომ
       ვენდორს სუფთა ნივთი გაჰქონდა მოდერაციაში და შემდეგ ჩაწერდა
       „სრულიად უსაფრთხოა, სერტიფიცირებულია", რასაც ადმინი ვერასდროს
       ნახავდა. ორივე მხარე `?? ""`-ით სწორდება, თორემ ძველი პროდუქტი,
       რომელსაც ეს ველი საერთოდ არ აქვს, პირველივე რედაქტირებაზე უმიზეზოდ
       დადგებოდა რიგში. */
    (before.safetyWarning ?? "") !== (after.safetyWarning ?? "") ||
    before.images.length !== after.images.length ||
    before.images.some((image, index) => image !== after.images[index])
  );
}

/**
 * არსებული პროდუქტის შენახვა.
 *
 * აბრუნებს `true`-ს, თუ ცვლილებამ პროდუქტი ხელახლა მოდერაციაზე გაუშვა.
 *
 * მზაობა აქ არ მოწმდება, მხოლოდ მაღაზიის სტატუსი და მფლობელობა.
 * რედაქტირება ახალი დაპირება არ არის: ნივთი უკვე დგას, ხოლო შევსებული
 * პროფილის მოთხოვნა უარყოფილი პროდუქტის გასწორებას შეაფერხებდა.
 */
export async function updateVendorProduct(
  uid: string,
  productId: string,
  body: unknown
): Promise<boolean> {
  const input = productInput(body);
  const [vendor, category] = await Promise.all([
    approvedVendor(uid),
    listingCategory(input.categoryId, "product"),
  ]);

  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  const snap = await ref.get();
  if (!snap.exists) throw new ListingError("პროდუქტი ვერ მოიძებნა");

  const before = snap.data() as Product;
  if (before.vendorId !== uid) {
    throw new ListingError("ეს პროდუქტი სხვა მაღაზიას ეკუთვნის");
  }

  const backToModeration =
    before.status === "approved" && contentChanged(before, input);

  const fields = await productFields(input, category);
  await ref.update({
    ...fields,
    ...(backToModeration
      ? // ძველი უარყოფის მიზეზი ახალ განხილვას არ უნდა ერეოდეს
        { status: "pending", rejectionReason: FieldValue.delete() }
      : {}),
    updatedAt: Date.now(),
  });

  /* დამტკიცებული პროდუქტის ბრენდი ფილტრის სიაშიც უნდა მოხვდეს.

     ეს ხვრელი ცნობილი იყო და გამოსწორება ვერ ხერხდებოდა: ბრენდს ვენდორი
     ცვლიდა ბრაუზერიდან, `settings/*`-ის ჩაწერა კი მხოლოდ ადმინს შეუძლია.
     შედეგად დამტკიცებულ ნივთს შეიძლებოდა ისეთი ბრენდი ჰქონოდა, რომელიც
     ფილტრში საერთოდ არ ჩანდა. ახლა შენახვა სერვერზეა და ერთი ჩაწერით
     იხურება. მოდერაციაზე დაბრუნებულს არ ვწერთ: ის კატალოგიდან მოიხსნა და
     ცარიელი ვარიანტი ფილტრში ზუსტად ის შეცდომაა, რომლის თავიდან
     ასაცილებლადაც სია დამტკიცების მომენტში ივსება. */
  if (!backToModeration && before.status === "approved") {
    // ცნობილ დაწერილობაზე მოყვანილი ბრენდი და არა ის, რაც ვენდორმა აკრიფა
    await rememberBrand(fields.brand, category.parentId);
  }

  /* კატალოგი მხოლოდ მაშინ განახლდება, თუ ცვლილება მასში ჩანს: ან ნივთი
     გამოქვეყნებულია (ახალი ფასი, ახალი მარაგი), ან სწორედ ახლა მოიხსნა.
     მოდერაციაზე მდგარი ნივთის რედაქტირება კატალოგს არ ეხება. */
  if (before.status === "approved") refreshCatalog();

  if (backToModeration) {
    await notifyModerationQueue({
      type: "product.submitted",
      title: "შეცვლილი პროდუქტი მოდერაციაზე",
      body: `${vendor.businessName}: „${input.name}" შეიცვალა და ხელახლა ელოდება შემოწმებას.`,
      href: "/admin/products",
    });
  }

  return backToModeration;
}
