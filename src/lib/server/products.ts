import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { CATALOG_FACETS_DOC } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import { buildSearchTokens } from "@/lib/search-tokens.mjs";
import { isProductOnSale } from "@/lib/product-sale.mjs";
import { GENDERS } from "@/lib/taxonomy";
import { safeStock } from "@/lib/stock";
import type { ProductInput, ProductUpdateResult } from "@/lib/listing-input";
import {
  ListingError,
  approvedVendor,
  listingAgeGroups,
  listingCategory,
  writeListing,
  listingDescription,
  listingImages,
  listingName,
  listingSafetyWarning,
  listingTags,
  notifyModerationQueue,
  sellingVendor,
} from "@/lib/server/listings";
import { refreshCatalog } from "@/lib/server/cache";
import {
  RevisionError,
  contentOf,
  readRevision,
  revisionRef,
  stageRevision,
  type ListingRevision,
} from "@/lib/server/listing-revisions";
import { notify } from "@/lib/server/notify";
import { vendorIsLive } from "@/lib/server/vendors";
import type { Category, Gender, Product } from "@/types";

export class ModerationError extends Error {}

/** რა სტატუსი მიიღო განცხადებამ. `suspended`: დადასტურდა, მაღაზია შეჩერებულია */
export interface ModerationResult {
  status: "approved" | "suspended" | "rejected";
}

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
): Promise<ModerationResult> {
  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  if (action === "reject" && !reason?.trim()) {
    throw new ModerationError("უარის მიზეზი სავალდებულოა");
  }

  const now = Date.now();
  /* ნიშნული იმავე ფასიდან ივსება, რომელიც დამტკიცების მომენტში ბაზაშია.
     მაღაზიის სტატუსიც იმავე ტრანზაქციაშია: შეჩერება და დამტკიცება
     ერთდროულად რომ მოხდეს, ნივთი საიტზე მაინც არ უნდა გავიდეს. */
  const { product, status } = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ModerationError("პროდუქტი ვერ მოიძებნა");
    const current = snap.data() as Product;
    const held = action === "approve" && !(await vendorIsLive(tx, current.vendorId));
    const next: ModerationResult["status"] = action === "approve" ? (held ? "suspended" : "approved") : "rejected";
    tx.update(ref, action === "approve"
      ? { status: next, updatedAt: now, onSale: isProductOnSale(current) }
      : { status: next, rejectionReason: reason!.trim(), updatedAt: now });
    return { product: current, status: next };
  });

  /* შეჩერებული მაღაზიის ნივთის ბრენდიც ახლა იწერება: აღდგენა მას არ
     ჩაწერს, და შეჩერებამდე დამტკიცებული ნივთების ბრენდები ისედაც სიაშია. */
  if (status !== "rejected") {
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
        status === "approved"
          ? "პროდუქტი გამოქვეყნდა"
          : status === "suspended"
            ? "პროდუქტი დადასტურდა"
            : "პროდუქტს უარი ეთქვა",
      body:
        status === "approved"
          ? `„${product.name}" კატალოგშია და იყიდება.`
          : status === "suspended"
            ? `„${product.name}" საიტზე მაღაზიის აღდგენის შემდეგ გამოჩნდება.`
            : `„${product.name}": ${reason!.trim()}`,
      href: "/vendor/products",
    },
  ]);

  return { status };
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
  const ref = adminDb.collection(COLLECTIONS.products).doc();
  await writeListing(ref, input.categoryId, {
    ...(await productFields(input, category)),
    vendorId: uid,
    slug: makeSlug(input.name),
    status: "pending",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  }, true);

  await notifyModerationQueue({
    type: "product.submitted",
    title: "ახალი პროდუქტი მოდერაციაზე",
    body: `${vendor.businessName}: „${input.name}" ელოდება შემოწმებას.`,
    href: "/admin/products",
  });

  return ref.id;
}

/**
 * არსებული პროდუქტის შენახვა.
 *
 * აბრუნებს ჩაწერილ მარაგს, უარყოფილის ხელახლა გაგზავნას და იმას, ელოდება
 * თუ არა შიგთავსის ცვლილება შემოწმებას.
 *
 * დამტკიცებულ ნივთზე სახელი, აღწერა, ფოტოები და უსაფრთხოების გაფრთხილება
 * მაშინვე არ იცვლება: ეს ზუსტად ის ოთხია, რასაც ადმინი დამტკიცებისას
 * ამოწმებს, და მათი თავისუფალი შეცვლა ნიშნავდა, რომ სუფთა ნივთს დამტკიცების
 * შემდეგ „სრულიად უსაფრთხოა, სერტიფიცირებულია" ეწერებოდა, რასაც ადმინი
 * ვერასდროს ნახავდა. ცვლილება `listingRevisions`-ში ელოდება, საიტზე კი
 * დამტკიცებული ვერსია რჩება და იყიდება (იხ. `listing-revisions.ts`). ფასი,
 * მარაგი და დანარჩენი მაშინვე აისახება: ყოველდღიურად იცვლება, და ყოველი
 * ფასდაკლება რომ შემოწმებას ელოდებოდეს, ვენდორი ფასს ვეღარ მართავდა.
 *
 * მზაობა აქ არ მოწმდება, მხოლოდ მაღაზიის სტატუსი და მფლობელობა.
 * რედაქტირება ახალი დაპირება არ არის: ნივთი უკვე დგას, ხოლო შევსებული
 * პროფილის მოთხოვნა უარყოფილი პროდუქტის გასწორებას შეაფერხებდა.
 */
export async function updateVendorProduct(
  uid: string,
  productId: string,
  body: unknown
): Promise<ProductUpdateResult> {
  const stockSeen = (body as ProductInput | null)?.stockSeen;
  if (typeof stockSeen !== "number" || !Number.isSafeInteger(stockSeen) || stockSeen < 0) {
    throw new ListingError("გვერდი განაახლეთ და ხელახლა შეინახეთ: მარაგი შეიძლება ამასობაში შეიცვალა.");
  }
  const input = productInput(body);
  const [vendor, category] = await Promise.all([
    approvedVendor(uid),
    listingCategory(input.categoryId, "product"),
  ]);

  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  const { stock: requestedStock, ...fields } = await productFields(input, category);
  const { before, backToModeration, staged, stock } = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ListingError("პროდუქტი ვერ მოიძებნა");
    const before = snap.data() as Product;
    if (before.vendorId !== uid) {
      throw new ListingError("ეს პროდუქტი სხვა მაღაზიას ეკუთვნის");
    }
    const categorySnap = await tx.get(adminDb.collection(COLLECTIONS.categories).doc(input.categoryId));
    if (!categorySnap.exists) {
      throw new ListingError("არჩეული კატეგორია აღარ არსებობს. აირჩიეთ სხვა და შეინახეთ ხელახლა.");
    }
    const revisionSnap = await tx.get(revisionRef("products", productId));
    const previous = revisionSnap.exists ? (revisionSnap.data() as ListingRevision) : null;
    const now = Date.now();

    /* დამტკიცებულის გარდა შეჩერებულიც დაცულია: მაღაზიის აღდგენა მას
       შემოწმების გარეშე დააბრუნებდა საიტზე */
    const guarded = before.status === "approved" || before.status === "suspended";
    const backToModeration = before.status === "rejected";
    const staged = guarded
      ? stageRevision(tx, {
          kind: "products",
          listingId: productId,
          vendorId: uid,
          live: contentOf("products", before),
          proposed: contentOf("products", input),
          previous,
          now,
        })
      : null;
    // დაუცველზე (მოდერაციაზე, უარყოფილზე) ცვლილება პირდაპირ იწერება
    if (!guarded && previous) tx.delete(revisionRef("products", productId));

    /* ფორმის გახსნის შემდეგ გაყიდული ან დაჯავშნილი ცალი არ უნდა დაბრუნდეს.
       წაკითხვა და სხვაობის დამატება ერთ ტრანზაქციაშია, checkout-ის პარალელურადაც. */
    const current = safeStock(before.stock);
    const delta = requestedStock - stockSeen;
    const stock = Math.max(0, current + delta);
    tx.update(ref, {
      ...fields,
      /* დაცულ ნივთზე საიტის შიგთავსი უცვლელი რჩება, საძიებო სიტყვებიც მისი
         სახელიდან, თორემ ნივთი დაუმოწმებელი სახელით მოიძებნებოდა */
      ...(guarded
        ? {
            name: before.name,
            description: before.description,
            images: before.images,
            safetyWarning: before.safetyWarning ?? "",
            searchTokens: buildSearchTokens({
              name: before.name,
              brand: fields.brand,
              tags: fields.tags,
              categoryName: category.name,
            }),
            changesPendingAt: staged?.submittedAt ?? null,
            // ახალი ცვლილება ძველ უარს აღარ უნდა ატარებდეს
            ...(staged?.fresh ? { changesRejection: FieldValue.delete() } : {}),
          }
        : previous
          ? { changesPendingAt: null }
          : {}),
      ...(delta !== 0 ? { stock } : {}),
      inStock: stock > 0,
      ...(backToModeration
        ? // ძველი უარყოფის მიზეზი ახალ განხილვას არ უნდა ერეოდეს
          { status: "pending", rejectionReason: FieldValue.delete() }
        : {}),
      updatedAt: now,
    });
    return { before, backToModeration, staged, stock };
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
      title: "შესწორებული პროდუქტი მოდერაციაზე",
      body: `${vendor.businessName}: „${input.name}" გასწორდა და ხელახლა ელოდება შემოწმებას.`,
      href: "/admin/products",
    });
  }
  if (staged?.pending && staged.fresh) {
    await notifyModerationQueue({
      type: "product.submitted",
      title: "პროდუქტის ცვლილება შემოწმებას ელოდება",
      body: `${vendor.businessName}: „${before.name}" შეიცვალა. საიტზე ძველი ვერსია ჩანს, სანამ ცვლილებას არ დაადასტურებთ.`,
      href: "/admin/products",
    });
  }

  return { backToModeration, changesPending: staged?.pending ?? false, stock };
}

/**
 * დამტკიცებული პროდუქტის ცვლილების დადასტურება ან უარყოფა.
 *
 * დადასტურებისას ახალი შიგთავსი საიტზე გადის და საძიებო სიტყვები ახალი
 * სახელიდან ითვლება, აქ და არა სხვაგან, იმავე წესით, რაც შენახვისას
 * (`productFields`). უარყოფისას საიტზე ძველი ვერსია რჩება, მიზეზი კი
 * ნივთზე იწერება, რომ მაღაზიამ ის რედაქტირების გვერდზეც ნახოს და არა
 * მხოლოდ შეტყობინებაში.
 */
export async function moderateProductChanges(
  productId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<void> {
  if (action === "reject" && !reason?.trim()) {
    throw new RevisionError("უარის მიზეზი სავალდებულოა");
  }
  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  const now = Date.now();
  const outcome = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const revision = await readRevision(tx, "products", productId);
    /* წაშლილი ნივთის ცვლილება იშლება და შეცდომა ტრანზაქციის შემდეგ
       ისვრის: შიგნით გასროლილი წაშლასაც გააუქმებდა */
    if (!snap.exists) {
      tx.delete(revisionRef("products", productId));
      return null;
    }
    const product = snap.data() as Product;
    const category = await tx.get(adminDb.collection(COLLECTIONS.categories).doc(product.categoryId));
    const content = revision.content;
    tx.update(
      ref,
      action === "approve"
        ? {
            name: content.name,
            description: content.description,
            images: content.images,
            safetyWarning: content.safetyWarning ?? "",
            searchTokens: buildSearchTokens({
              name: content.name,
              brand: product.brand,
              tags: product.tags ?? [],
              categoryName: (category.data() as Category | undefined)?.name ?? "",
            }),
            changesPendingAt: null,
            changesRejection: FieldValue.delete(),
            updatedAt: now,
          }
        : { changesPendingAt: null, changesRejection: { reason: reason!.trim(), at: now }, updatedAt: now }
    );
    tx.delete(revisionRef("products", productId));
    return { product, content };
  });
  if (!outcome) throw new RevisionError("პროდუქტი წაშლილია. ცვლილება რიგიდან მოიხსნა.");
  const { product, content } = outcome;

  if (action === "approve") refreshCatalog();

  await notify([
    {
      uid: product.vendorId,
      type: action === "approve" ? "product.approved" : "product.rejected",
      title: action === "approve" ? "ცვლილება დადასტურდა" : "ცვლილებაზე უარი ეთქვა",
      body:
        action === "approve"
          ? `„${content.name}": ახალი სახელი, აღწერა და ფოტოები უკვე საიტზეა.`
          : `„${product.name}" საიტზე წინა ვერსიით დარჩა. მიზეზი: ${reason!.trim()}`,
      href: `/vendor/products/${productId}`,
    },
  ]);
}

/* ==========================================================================
   მარაგის სწრაფი შეცვლა სიიდან.

   ადრე ვენდორის ბრაუზერი ბაზაში საბოლოო რიცხვს წერდა, ეკრანზე ნაჩვენებიდან
   დათვლილს. ეკრანი ჩატვირთვის შემდეგ ბერდება: თუ ამასობაში ერთი ცალი
   გაიყიდა, „+1" გაყიდულ ცალს მარაგში აბრუნებდა და იგივე ნივთი მეორედ
   იყიდებოდა. წესები კი ნებისმიერ მნიშვნელობას იღებდნენ, `NaN`-საც, რაზეც
   checkout-ის შედარება `NaN < 1` ტყუილია და ყიდვა გადიოდა (j6-vendor V3).

   ახლა ბრაუზერი მხოლოდ ცვლილებას აგზავნის (`delta`), სერვერი კი მას
   ტრანზაქციაში უმატებს იმას, რაც ბაზაშია. „ამოიწურა" პირდაპირ ნულია
   (`set`), რადგან ის განზრახ განაცხადია და არა დათვლა.
   ========================================================================== */

/** ერთ დაჭერაზე ამაზე დიდი ცვლილება შეცდომაა და არა მარაგი */
const MAX_STOCK_STEP = 10_000;

export async function changeVendorStock(
  uid: string,
  productId: string,
  body: unknown
): Promise<number> {
  const data = (body ?? {}) as { delta?: unknown; set?: unknown };
  const delta = data.delta === undefined ? null : Number(data.delta);
  const set = data.set === undefined ? null : Number(data.set);
  if ((delta === null) === (set === null)) {
    throw new ListingError("მიუთითეთ, რამდენით შეიცვალოს მარაგი");
  }
  if (
    (delta !== null && (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_STOCK_STEP)) ||
    (set !== null && (!Number.isInteger(set) || set < 0 || set > MAX_STOCK_STEP))
  ) {
    throw new ListingError("მარაგი მთელი რიცხვი უნდა იყოს");
  }

  await approvedVendor(uid);

  const ref = adminDb.collection(COLLECTIONS.products).doc(productId);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ListingError("პროდუქტი ვერ მოიძებნა");
    const product = snap.data() as Product;
    if (product.vendorId !== uid) {
      throw new ListingError("ეს პროდუქტი სხვა მაღაზიას ეკუთვნის");
    }

    // ძველი გაფუჭებული მნიშვნელობა ნულად ითვლება და არა მარაგად
    const current = safeStock(product.stock);
    const next = set ?? Math.max(0, current + delta!);
    const now = Date.now();
    tx.update(ref, {
      stock: next,
      inStock: next > 0,
      stockUpdatedAt: now,
      updatedAt: now,
    });
    return next;
  });
}
