import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import { buildSearchTokens } from "@/lib/search-tokens.mjs";
import { CITIES, OTHER_CITY } from "@/lib/regions";
import type { ServiceInput } from "@/lib/listing-input";
import {
  ListingError,
  approvedVendor,
  listingAgeGroups,
  listingCategory,
  writeListing,
  listingDescription,
  listingImages,
  listingName,
  listingTags,
  notifyModerationQueue,
  sellingVendor,
} from "@/lib/server/listings";
import { refreshCatalog } from "@/lib/server/cache";
import { notify } from "@/lib/server/notify";
import type { ModerationResult } from "@/lib/server/products";
import { vendorIsLive } from "@/lib/server/vendors";
import type { Category, Service } from "@/types";

export class ServiceModerationError extends Error {}

/**
 * სერვისის მოდერაცია.
 *
 * პროდუქტის `moderateProduct`-ის სარკეა და იმავე მიზეზით ცხოვრობს სერვერზე:
 * ვენდორს უნდა შეატყობინოს, ხოლო სხვისთვის შეტყობინების ჩაწერა კლიენტს არ
 * შეუძლია და არც უნდა შეეძლოს.
 *
 * ბრენდის ჩაწერა აქ არ არის: ბრენდი სერვისს არ აქვს, ფილტრი ქალაქზე და
 * ასაკზე დგას, ორივე კი თვით დოკუმენტზე წერია და ცალკე სიას არ საჭიროებს.
 */
export async function moderateService(
  serviceId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<ModerationResult> {
  const ref = adminDb.collection(COLLECTIONS.services).doc(serviceId);
  if (action === "reject" && !reason?.trim()) {
    throw new ServiceModerationError("უარის მიზეზი სავალდებულოა");
  }

  const now = Date.now();
  /* მაღაზიის სტატუსი ტრანზაქციაში, პროდუქტის მიზეზით: შეჩერებული მაღაზიის
     სერვისი დადასტურებისას `suspended` ხდება და აღდგენისას გამოჩნდება. */
  const { service, status } = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ServiceModerationError("სერვისი ვერ მოიძებნა");
    const current = snap.data() as Service;
    const held = action === "approve" && !(await vendorIsLive(tx, current.vendorId));
    const next: ModerationResult["status"] = action === "approve" ? (held ? "suspended" : "approved") : "rejected";
    tx.update(
      ref,
      action === "approve"
        ? { status: next, updatedAt: now }
        : { status: next, rejectionReason: reason!.trim(), updatedAt: now }
    );
    return { service: current, status: next };
  });

  // სერვისების კატალოგიც მაშინვე, იმავე მიზეზით რაც პროდუქტზე
  refreshCatalog();

  await notify([
    {
      uid: service.vendorId,
      type: action === "approve" ? "service.approved" : "service.rejected",
      title:
        status === "approved"
          ? "სერვისი გამოქვეყნდა"
          : status === "suspended"
            ? "სერვისი დადასტურდა"
            : "სერვისს უარი ეთქვა",
      body:
        status === "approved"
          ? `„${service.name}" საიტზეა და ჯავშნის მოთხოვნებს იღებს.`
          : status === "suspended"
            ? `„${service.name}" საიტზე მაღაზიის აღდგენის შემდეგ გამოჩნდება.`
            : `„${service.name}": ${reason!.trim()}`,
      href: "/vendor/services",
    },
  ]);

  return { status };
}

/* ==========================================================================
   სერვისის შენახვა.

   პროდუქტის სარკეა და იმავე მიზეზით ცხოვრობს სერვერზე: ადმინს რიგში
   დადგომა უნდა შეეტყოს, ხოლო სხვისთვის შეტყობინების ჩაწერა ბრაუზერს არ
   შეუძლია.

   ერთი განსხვავებაა და ის ჯავშნის ბუნებიდან მოდის: სერვისზე თანხა ადგილზე
   იხდება და საკომისიო არ იჭრება, ამიტომ მზაობიდან მხოლოდ ტელეფონი
   მოწმდება. მიტანა და საბანკო ანგარიში აქ არაფერს ნიშნავს.
   ========================================================================== */

/* „სხვა დასახლება" არჩევანი მყიდველისთვისაა და არა ვენდორისთვის: სერვისი
   კონკრეტულ ქალაქებში სრულდება და ფილტრიც სწორედ იმ სიაზე დგას. */
const SERVICE_CITIES = CITIES.filter((city) => city !== OTHER_CITY);
const CITY_VALUES = new Set(SERVICE_CITIES);

/**
 * მოთხოვნის სხეული სერვისის ველებად.
 *
 * ფასი აქ ტექსტია და არა რიცხვი: თანხა ადგილზე იხდება, ვენდორი კი
 * „50₾ საათი" ან „30-დან 80₾-მდე" წერს. სავალდებულო არ არის, რადგან ბევრი
 * სერვისის ფასი მართლა მოლაპარაკებაზეა.
 */
function serviceInput(body: unknown): ServiceInput {
  const data = (body ?? {}) as Record<string, unknown>;

  const cities = Array.isArray(data.cities)
    ? data.cities.filter((city): city is string => typeof city === "string")
    : [];
  for (const city of cities) {
    if (!CITY_VALUES.has(city)) throw new ListingError("ქალაქი არასწორია");
  }
  if (cities.length === 0) {
    throw new ListingError("მიუთითეთ მინიმუმ ერთი ქალაქი");
  }

  return {
    name: listingName(data.name),
    description: listingDescription(data.description),
    priceInfo:
      typeof data.priceInfo === "string" ? data.priceInfo.trim().slice(0, 120) : "",
    images: listingImages(data.images),
    categoryId: typeof data.categoryId === "string" ? data.categoryId.trim() : "",
    // ერთიან თანმიმდევრობაზე მოდის და არა იმ რიგით, რომლითაც მოვიდა
    cities: SERVICE_CITIES.filter((city) => cities.includes(city)),
    ageGroups: listingAgeGroups(data.ageGroups),
    tags: listingTags(data.tags),
  };
}

/**
 * ფილტრაციის დუბლირებული ველები.
 *
 * იგივე მიზეზი, რაც პროდუქტზე: სხვა გზით ჩაწერილი სერვისი კატალოგში
 * უბრალოდ არ გამოჩნდება და ეს შეცდომა მდუმარეა.
 */
function serviceFields(input: ServiceInput, category: Category) {
  const tags = input.tags ?? [];

  return {
    ...input,
    tags,
    parentCategoryId: category.parentId,
    /* კატეგორიის სახელიც შედის, რომ „ფოტოსესია" განყოფილების სერვისები
       მაშინაც მოიძებნოს, როცა ეს სიტყვა თვით სახელში არ წერია. ბრენდი
       სერვისს არ აქვს, ამიტომ ველი ცარიელი მიდის. */
    searchTokens: buildSearchTokens({
      name: input.name,
      tags,
      categoryName: category.name,
    }),
  };
}

/** ახალი სერვისი. აბრუნებს ჩაწერილი დოკუმენტის id-ს. */
export async function createVendorService(
  uid: string,
  body: unknown
): Promise<string> {
  const input = serviceInput(body);
  const [vendor, category] = await Promise.all([
    sellingVendor(uid, "service"),
    listingCategory(input.categoryId, "service"),
  ]);

  const now = Date.now();
  const ref = adminDb.collection(COLLECTIONS.services).doc();
  await writeListing(ref, input.categoryId, {
    ...serviceFields(input, category),
    vendorId: uid,
    slug: makeSlug(input.name),
    status: "pending",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  }, true);

  await notifyModerationQueue({
    type: "service.submitted",
    title: "ახალი სერვისი მოდერაციაზე",
    body: `${vendor.businessName}: „${input.name}" ელოდება შემოწმებას.`,
    href: "/admin/services",
  });

  return ref.id;
}

/**
 * ის ველები, რომელთა შეცვლაც დამტკიცებულ სერვისს მოდერაციაზე აბრუნებს.
 *
 * იგივე წესია, რაც პროდუქტზე: სახელი, აღწერა და ფოტოები არის ზუსტად ის, რასაც
 * ადმინი ამოწმებდა. ფასის ტექსტი განზრახ არ ითვლება, თორემ სეზონური ფასის
 * შესწორება ვენდორს ერთი კვირით საიტიდან მოხსნიდა.
 */
function contentChanged(before: Service, after: ServiceInput): boolean {
  return (
    before.name !== after.name ||
    before.description !== after.description ||
    before.images.length !== after.images.length ||
    before.images.some((image, index) => image !== after.images[index])
  );
}

/**
 * არსებული სერვისის შენახვა.
 *
 * აბრუნებს `true`-ს, თუ ცვლილებამ სერვისი ხელახლა მოდერაციაზე გაუშვა.
 * მზაობა აქ არ მოწმდება, მხოლოდ მაღაზიის სტატუსი და მფლობელობა, იმავე
 * მიზეზით, რაც პროდუქტზე წერია.
 */
export async function updateVendorService(
  uid: string,
  serviceId: string,
  body: unknown
): Promise<boolean> {
  const input = serviceInput(body);
  const [vendor, category] = await Promise.all([
    approvedVendor(uid),
    listingCategory(input.categoryId, "service"),
  ]);

  const ref = adminDb.collection(COLLECTIONS.services).doc(serviceId);
  const snap = await ref.get();
  if (!snap.exists) throw new ListingError("სერვისი ვერ მოიძებნა");

  const before = snap.data() as Service;
  if (before.vendorId !== uid) {
    throw new ListingError("ეს სერვისი სხვა მაღაზიას ეკუთვნის");
  }

  const backToModeration =
    before.status === "rejected" || (before.status === "approved" && contentChanged(before, input));

  await writeListing(ref, input.categoryId, {
    ...serviceFields(input, category),
    ...(backToModeration
      ? // ძველი უარყოფის მიზეზი ახალ განხილვას არ უნდა ერეოდეს
        { status: "pending", rejectionReason: FieldValue.delete() }
      : {}),
    updatedAt: Date.now(),
  });

  // მხოლოდ მაშინ, თუ ცვლილება კატალოგში ჩანს (იხ. `products.ts`)
  if (before.status === "approved") refreshCatalog();

  if (backToModeration) {
    await notifyModerationQueue({
      type: "service.submitted",
      title: "შეცვლილი სერვისი მოდერაციაზე",
      body: `${vendor.businessName}: „${input.name}" შეიცვალა და ხელახლა ელოდება შემოწმებას.`,
      href: "/admin/services",
    });
  }

  return backToModeration;
}
