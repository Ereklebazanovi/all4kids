import "server-only";
import type { DocumentReference, DocumentData } from "firebase-admin/firestore";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { SAFETY_LIMIT } from "@/lib/listing-input";
import { AGE_GROUPS } from "@/lib/taxonomy";
import { readinessGaps, type ReadinessPurpose } from "@/lib/vendor-readiness";
import { adminUids, notify } from "@/lib/server/notify";
import type { AgeGroup, Category, NotificationType, Vendor } from "@/types";

/* ==========================================================================
   რაც პროდუქტისა და სერვისის შენახვას საერთო აქვს.

   ორივე ერთსა და იმავე ჭიშკარს გადის: მაღაზია დამტკიცებული უნდა იყოს,
   პროფილი შევსებული, კატეგორია არსებული და სწორი ხიდან, ტექსტი გასუფთავებული.
   ეს წესები ორ ფაილში რომ დაწერილიყო, ერთი დღეს დაშორდებოდა და ერთი ხვრელი
   მეორეზე გვიან შეიკერებოდა.
   ========================================================================== */

/** ვენდორის შეცდომა: მიზეზი პირდაპირ მას ეჩვენება */
export class ListingError extends Error {}

/** კატეგორიის წაშლა და მასში ახალი ჩანაწერის შენახვა ერთმანეთს ვერ ასცდება. */
export async function writeListing(ref: DocumentReference, categoryId: string, data: DocumentData, create = false) {
  await adminDb.runTransaction(async (tx) => {
    const category = await tx.get(adminDb.collection(COLLECTIONS.categories).doc(categoryId));
    if (!category.exists) throw new ListingError("არჩეული კატეგორია აღარ არსებობს. აირჩიეთ სხვა და შეინახეთ ხელახლა.");
    if (create) tx.create(ref, data);
    else tx.update(ref, data);
  });
}

/* ჭერები. ფორმა თავადაც ჭრის თეგებს, მაგრამ ფორმა მოთხოვნის ერთადერთი
   ავტორი არ არის: ჭერი აქ იმისთვისაა, რომ ერთმა დოკუმენტმა ინდექსი არ
   გაბეროს. */
const MAX_IMAGES = 10;
const MAX_TAGS = 12;
const MAX_NAME = 120;
const MAX_DESCRIPTION = 5000;

const AGE_VALUES = new Set<string>(AGE_GROUPS.map((item) => item.value));

/**
 * დამტკიცებული მაღაზია.
 *
 * ერთი წაკითხვაა ვენდორის დოკუმენტზე და მას სხვა გზა არ აქვს: `delivery`,
 * `payout` და `contacts` სწორედ იმ დოკუმენტში წერია, ხოლო სახელი
 * შეტყობინების ტექსტში მიდის.
 */
export async function approvedVendor(uid: string): Promise<Vendor> {
  const snap = await adminDb.collection(COLLECTIONS.vendors).doc(uid).get();
  if (!snap.exists) {
    throw new ListingError("მაღაზია ვერ მოიძებნა. ჯერ გაიარეთ რეგისტრაცია.");
  }

  const vendor = { id: snap.id, ...snap.data() } as Vendor;
  if (vendor.status !== "approved") {
    throw new ListingError(
      vendor.status === "pending"
        ? "მაღაზია ჯერ დამტკიცების რიგშია. დამტკიცების შემდეგ დამატება მაშინვე შეგეძლებათ."
        : "მაღაზიას პლატფორმაზე მუშაობა შეჩერებული აქვს. დაგვიკავშირდით დეტალებისთვის."
    );
  }

  return vendor;
}

/**
 * მაღაზია, რომელსაც ამ ტიპის განცხადების გამოქვეყნება შეუძლია.
 *
 * მზაობა აქამდე მხოლოდ ინტერფეისში მოწმდებოდა (`ReadinessGate` ფორმას არ
 * ხატავდა), ანუ ბარიერი თავაზიანობა იყო და არა ბარიერი. ახლა შენახვა
 * სერვერზეა და შემოწმებაც იქ დგას, სადაც მისი გვერდის ავლა არ ხერხდება.
 */
export async function sellingVendor(
  uid: string,
  purpose: ReadinessPurpose
): Promise<Vendor> {
  const vendor = await approvedVendor(uid);

  const gaps = readinessGaps(vendor, purpose);
  if (gaps.length > 0) {
    throw new ListingError(
      `ჯერ შეავსეთ პროფილში: ${gaps.map((gap) => gap.label).join(", ")}.`
    );
  }

  return vendor;
}

/**
 * კატეგორია, რომელშიც ვენდორმა ნივთი დადო.
 *
 * `kind` შემოწმებით პროდუქტი სერვისების ხეში ვერ ჩავარდება. ეს არა
 * თეორიული სისუფთავე, არამედ ორი კატალოგის საკითხია: სერვისების
 * განყოფილებაში მოხვედრილი პროდუქტი მშობელს იმ სიაში დახვდებოდა, სადაც
 * ღილაკი „დაჯავშნა" წერია, ყიდვა კი შეუძლებელია.
 */
export async function listingCategory(
  categoryId: string,
  kind: Category["kind"]
): Promise<Category> {
  const clean = categoryId?.trim();
  if (!clean) throw new ListingError("აირჩიეთ კატეგორია");

  const snap = await adminDb.collection(COLLECTIONS.categories).doc(clean).get();
  if (!snap.exists) {
    throw new ListingError("არჩეული კატეგორია აღარ არსებობს. აირჩიეთ სხვა.");
  }

  const category = { id: snap.id, ...snap.data() } as Category;
  if (category.kind !== kind) {
    throw new ListingError(
      kind === "product"
        ? "არჩეული კატეგორია სერვისებისაა. აირჩიეთ პროდუქტის კატეგორია."
        : "არჩეული კატეგორია პროდუქტებისაა. აირჩიეთ სერვისის კატეგორია."
    );
  }

  return category;
}

/* --- ტექსტისა და სიების გასუფთავება ---

   მოთხოვნის სხეული ნებისმიერი შეიძლება იყოს, ამიტომ ყველა ველი `unknown`-იდან
   მოდის და ტიპი აქ იბადება. */

export function listingName(value: unknown): string {
  const clean = typeof value === "string" ? value.trim() : "";
  if (clean.length < 2) throw new ListingError("შეიყვანეთ დასახელება");
  return clean.slice(0, MAX_NAME);
}

/**
 * უსაფრთხოების გაფრთხილება.
 *
 * არასდროს აგდებს შეცდომას: ველი არჩევითია, ანუ ცარიელი სწორი პასუხია.
 * გრძელი ტექსტი იჭრება და არა უარყოფილი, რადგან შენახვის შეჩერება იმ
 * ველის გამო, რომელიც ვენდორს არც კი სთხოვეს, ნივთს კატალოგიდან ტოვებს.
 *
 * სტრიქონი ბრუნდება და არა `undefined`, იმავე მიზეზით, რის გამოც
 * `canonicalBrand` ცარიელ სტრიქონს აბრუნებს: Firestore-ს
 * `ignoreUndefinedProperties` ჩართული არ აქვს, ანუ `undefined` ჩაწერისას
 * გაფრენს.
 */
export function listingSafetyWarning(value: unknown): string {
  const clean = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return clean.slice(0, SAFETY_LIMIT);
}

export function listingDescription(value: unknown): string {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) throw new ListingError("შეავსეთ აღწერა");
  return clean.slice(0, MAX_DESCRIPTION);
}

/**
 * ფოტოები.
 *
 * ერთი მაინც სავალდებულოა და ეს იმავე წესის გამეორებაა, რასაც ფორმა ამბობს:
 * ფოტოს გარეშე ნივთი კატალოგში ცარიელ ოთხკუთხედად დგას და არავინ ხსნის.
 */
export function listingImages(value: unknown): string[] {
  const images = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && !!item.trim())
    : [];
  if (images.length === 0) {
    throw new ListingError("დაამატეთ მინიმუმ ერთი ფოტო");
  }
  return images.slice(0, MAX_IMAGES).map((image) => image.trim());
}

/**
 * ასაკობრივი ჯგუფები.
 *
 * ერთიან თანმიმდევრობაზე მოდის და არა იმ რიგით, რომლითაც მოვიდა: სია
 * პროდუქტის გვერდზე ისე უნდა იკითხებოდეს, როგორც ასაკი იზრდება, და არა
 * ისე, როგორც ვენდორმა ჩიპებს დააჭირა.
 */
export function listingAgeGroups(value: unknown): AgeGroup[] {
  const chosen = new Set(
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : []
  );
  /* უცნობი მნიშვნელობა ჩუმად არ ქრება: ის ან ფორმის შეცდომაა, ან
     ხელით აწყობილი მოთხოვნა, და ორივე შემთხვევაში სჯობს ითქვას. */
  for (const value of chosen) {
    if (!AGE_VALUES.has(value)) {
      throw new ListingError("ასაკობრივი ჯგუფი არასწორია");
    }
  }

  const groups = AGE_GROUPS.filter((item) => chosen.has(item.value)).map(
    (item) => item.value
  );
  if (groups.length === 0) {
    throw new ListingError("მიუთითეთ მინიმუმ ერთი ასაკობრივი ჯგუფი");
  }
  return groups;
}

export function listingTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, MAX_TAGS);
}

/**
 * ადმინის რიგში დადგომა.
 *
 * ეს არის ის მომენტი, რომლის გამოც შენახვა საერთოდ გადმოვიდა სერვერზე.
 * ვენდორი პროდუქტს მოდერაციაზე აგზავნიდა და ადმინთან ზარი არსად ირეკებოდა:
 * ნივთი რიგში იდგა მანამ, სანამ ადმინი პანელს შემთხვევით არ გახსნიდა.
 * ვენდორისთვის ეს დაკარგული დღეებია, ჩვენთვის კი დაკარგული გაყიდვა.
 *
 * `notify` შეცდომას არ აგდებს, ანუ შეტყობინების ჩავარდნა შენახვას უკან არ
 * აბრუნებს: პროდუქტი ბაზაშია, რაც მთავარი შედეგია.
 */
export async function notifyModerationQueue(entry: {
  type: NotificationType;
  title: string;
  body: string;
  href: string;
}): Promise<void> {
  const admins = await adminUids();
  await notify(admins.map((uid) => ({ uid, ...entry })));
}
