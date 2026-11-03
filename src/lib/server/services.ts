import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import { buildSearchTokens } from "@/lib/search-tokens.mjs";
import { CITIES, OTHER_CITY } from "@/lib/regions";
import type { ServiceInput, ServiceUpdateResult } from "@/lib/listing-input";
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
import {
  RevisionError,
  contentOf,
  readRevision,
  revisionRef,
  stageRevision,
  type ListingRevision,
} from "@/lib/server/listing-revisions";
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
 * არსებული სერვისის შენახვა.
 *
 * იგივე წესია, რაც პროდუქტზე (`updateVendorProduct`): დამტკიცებულ სერვისზე
 * სახელის, აღწერისა და ფოტოების ცვლილება შემოწმებას ელოდება, საიტზე კი
 * დამტკიცებული ვერსია რჩება და ჯავშნის მოთხოვნებს იღებს. ფასის ტექსტი,
 * ქალაქები და დანარჩენი მაშინვე აისახება, თორემ სეზონური ფასის შესწორება
 * შემოწმებას დაელოდებოდა.
 *
 * მზაობა აქ არ მოწმდება, მხოლოდ მაღაზიის სტატუსი და მფლობელობა, იმავე
 * მიზეზით, რაც პროდუქტზე წერია.
 */
export async function updateVendorService(
  uid: string,
  serviceId: string,
  body: unknown
): Promise<ServiceUpdateResult> {
  const input = serviceInput(body);
  const [vendor, category] = await Promise.all([
    approvedVendor(uid),
    listingCategory(input.categoryId, "service"),
  ]);

  const ref = adminDb.collection(COLLECTIONS.services).doc(serviceId);
  const fields = serviceFields(input, category);
  const { before, backToModeration, staged } = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ListingError("სერვისი ვერ მოიძებნა");
    const before = snap.data() as Service;
    if (before.vendorId !== uid) {
      throw new ListingError("ეს სერვისი სხვა მაღაზიას ეკუთვნის");
    }
    const categorySnap = await tx.get(adminDb.collection(COLLECTIONS.categories).doc(input.categoryId));
    if (!categorySnap.exists) {
      throw new ListingError("არჩეული კატეგორია აღარ არსებობს. აირჩიეთ სხვა და შეინახეთ ხელახლა.");
    }
    const revisionSnap = await tx.get(revisionRef("services", serviceId));
    const previous = revisionSnap.exists ? (revisionSnap.data() as ListingRevision) : null;
    const now = Date.now();

    const guarded = before.status === "approved" || before.status === "suspended";
    const backToModeration = before.status === "rejected";
    const staged = guarded
      ? stageRevision(tx, {
          kind: "services",
          listingId: serviceId,
          vendorId: uid,
          live: contentOf("services", before),
          proposed: contentOf("services", input),
          previous,
          now,
        })
      : null;
    if (!guarded && previous) tx.delete(revisionRef("services", serviceId));

    tx.update(ref, {
      ...fields,
      ...(guarded
        ? {
            name: before.name,
            description: before.description,
            images: before.images,
            searchTokens: buildSearchTokens({
              name: before.name,
              tags: fields.tags,
              categoryName: category.name,
            }),
            changesPendingAt: staged?.submittedAt ?? null,
            ...(staged?.fresh ? { changesRejection: FieldValue.delete() } : {}),
          }
        : previous
          ? { changesPendingAt: null }
          : {}),
      ...(backToModeration
        ? // ძველი უარყოფის მიზეზი ახალ განხილვას არ უნდა ერეოდეს
          { status: "pending", rejectionReason: FieldValue.delete() }
        : {}),
      updatedAt: now,
    });
    return { before, backToModeration, staged };
  });

  // მხოლოდ მაშინ, თუ ცვლილება კატალოგში ჩანს (იხ. `products.ts`)
  if (before.status === "approved") refreshCatalog();

  if (backToModeration) {
    await notifyModerationQueue({
      type: "service.submitted",
      title: "შესწორებული სერვისი მოდერაციაზე",
      body: `${vendor.businessName}: „${input.name}" გასწორდა და ხელახლა ელოდება შემოწმებას.`,
      href: "/admin/services",
    });
  }
  if (staged?.pending && staged.fresh) {
    await notifyModerationQueue({
      type: "service.submitted",
      title: "სერვისის ცვლილება შემოწმებას ელოდება",
      body: `${vendor.businessName}: „${before.name}" შეიცვალა. საიტზე ძველი ვერსია ჩანს, სანამ ცვლილებას არ დაადასტურებთ.`,
      href: "/admin/services",
    });
  }

  return { backToModeration, changesPending: staged?.pending ?? false };
}

/** დამტკიცებული სერვისის ცვლილების განხილვა, იხ. `moderateProductChanges` */
export async function moderateServiceChanges(
  serviceId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<void> {
  if (action === "reject" && !reason?.trim()) {
    throw new RevisionError("უარის მიზეზი სავალდებულოა");
  }
  const ref = adminDb.collection(COLLECTIONS.services).doc(serviceId);
  const now = Date.now();
  const outcome = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const revision = await readRevision(tx, "services", serviceId);
    if (!snap.exists) {
      tx.delete(revisionRef("services", serviceId));
      return null;
    }
    const service = snap.data() as Service;
    const category = await tx.get(adminDb.collection(COLLECTIONS.categories).doc(service.categoryId));
    const content = revision.content;
    tx.update(
      ref,
      action === "approve"
        ? {
            name: content.name,
            description: content.description,
            images: content.images,
            searchTokens: buildSearchTokens({
              name: content.name,
              tags: service.tags ?? [],
              categoryName: (category.data() as Category | undefined)?.name ?? "",
            }),
            changesPendingAt: null,
            changesRejection: FieldValue.delete(),
            updatedAt: now,
          }
        : { changesPendingAt: null, changesRejection: { reason: reason!.trim(), at: now }, updatedAt: now }
    );
    tx.delete(revisionRef("services", serviceId));
    return { service, content };
  });
  if (!outcome) throw new RevisionError("სერვისი წაშლილია. ცვლილება რიგიდან მოიხსნა.");
  const { service, content } = outcome;

  if (action === "approve") refreshCatalog();

  await notify([
    {
      uid: service.vendorId,
      type: action === "approve" ? "service.approved" : "service.rejected",
      title: action === "approve" ? "ცვლილება დადასტურდა" : "ცვლილებაზე უარი ეთქვა",
      body:
        action === "approve"
          ? `„${content.name}": ახალი სახელი, აღწერა და ფოტოები უკვე საიტზეა.`
          : `„${service.name}" საიტზე წინა ვერსიით დარჩა. მიზეზი: ${reason!.trim()}`,
      href: `/vendor/services/${serviceId}`,
    },
  ]);
}
