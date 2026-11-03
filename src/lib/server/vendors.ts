import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { checkIban, checkTaxId } from "@/lib/identifiers";
import { COMPANY } from "@/content/legal/company";
import { makeSlug } from "@/lib/slug";
import { PHONE_ERROR, isValidPhone, phoneDigits } from "@/lib/phone";
import { VENDOR_TERMS_VERSION } from "@/content/legal/vendor";
import {
  listingSummary,
  listingTotal,
  type ListingCounts,
} from "@/lib/listing-count";
import { refreshCatalog } from "@/lib/server/cache";
import { adminUids, notify } from "@/lib/server/notify";
import type {
  LegalType,
  ModerationStatus,
  PublicVendor,
  Vendor,
  VendorContacts,
  VendorStatus,
} from "@/types";

/**
 * მაღაზიის მისამართი დასახელებიდან.
 *
 * `makeSlug` ბოლოში ხუთ შემთხვევით სიმბოლოს ამატებს, ანუ შეჯახება
 * გამორიცხულია და შემოწმებაც ზედმეტია. პროდუქტზე ეს კარგია, მაღაზიაზე კი
 * არა: ეს ბმული ვენდორს ინსტაგრამის პროფილში უწერია და `bavshvebi-a7f3k`
 * იქ დაზიანებულად გამოიყურება. ამიტომ ჯერ სუფთა ვარიანტს ვცდით და
 * შემთხვევით ბოლოს მხოლოდ მაშინ ვამატებთ, როცა ის მართლა დაკავებულია.
 *
 * ერთი წაკითხვა თითო დამტკიცებაზე: ეს ის ადგილია, სადაც სუფთა მისამართი
 * ბევრად მეტად ღირს.
 */
async function uniqueVendorSlug(
  businessName: string,
  excludeId?: string
): Promise<string> {
  const withSuffix = makeSlug(businessName);
  const base = withSuffix.replace(/-[a-z0-9]{5}$/, "");
  if (!base) return withSuffix;

  const snap = await adminDb
    .collection(COLLECTIONS.vendors)
    .where("slug", "==", base)
    .limit(1)
    .get();

  const taken = snap.docs.some((doc) => doc.id !== excludeId);
  return taken ? withSuffix : base;
}

export class VendorApplicationError extends Error {}
export class VendorStatusError extends Error {}
export class PayoutAccountError extends Error {}

/** ანგარიშის მფლობელის სახელის ჭერი */
const MAX_ACCOUNT_HOLDER = 120;

/**
 * მაღაზიის საბანკო ანგარიში: ერთადერთი გზა მის ჩასაწერად.
 *
 * ადრე პროფილის გვერდი მას ბრაუზერიდან პირდაპირ წერდა, ანუ შეცვლა ჩუმად
 * ხდებოდა. ეს მაღაზიის ანგარიშის მოპარვის ყველაზე ღირებული ნაბიჯია:
 * შემოსავალი უცხო ანგარიშზე წავა, ადმინი კი გადარიცხვას ჩვეულებრივ
 * გააკეთებს. ამიტომ ჩაწერა სერვერზე გადავიდა (`firestore.rules` მას
 * ბრაუზერისთვის კეტავს) და ყოველ ცვლილებაზე ორი მხარე იგებს: ადმინი,
 * რომელიც ფულს აგზავნის, და მაღაზიის ნამდვილი მფლობელი, ელფოსტით,
 * რომელსაც მოპარული სესია ვერ შეცვლის.
 *
 * იგივე ნომრით და სახელით ხელახლა შენახვა არაფერს წერს და არავის აწუხებს:
 * პროფილის ფორმა ანგარიშს ყოველ შენახვაზე გზავნის.
 *
 * @returns `changed: false`, თუ არაფერი შეცვლილა
 */
export async function setPayoutAccount(
  vendorId: string,
  input: { iban: unknown; accountHolder: unknown }
): Promise<{ changed: boolean; payout: Vendor["payout"] }> {
  const checked = checkIban(typeof input.iban === "string" ? input.iban : "");
  if ("error" in checked) throw new PayoutAccountError(checked.error);
  const accountHolder =
    typeof input.accountHolder === "string"
      ? input.accountHolder.trim().slice(0, MAX_ACCOUNT_HOLDER)
      : "";
  if (!accountHolder) throw new PayoutAccountError("შეიყვანეთ ანგარიშის მფლობელის სახელი");

  const ref = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  let before: Vendor["payout"] | undefined;
  let after: Vendor["payout"] | undefined;
  let shop = "";

  await adminDb.runTransaction(async (tx) => {
    before = undefined;
    after = undefined;
    const snap = await tx.get(ref);
    if (!snap.exists) throw new PayoutAccountError("მაღაზია ვერ მოიძებნა.");
    const vendor = snap.data() as Vendor;
    shop = vendor.businessName?.trim() ?? "";
    before = vendor.payout;
    if (before?.iban === checked.value && before.accountHolder === accountHolder) return;

    const now = Date.now();
    after = {
      iban: checked.value,
      accountHolder,
      updatedAt: now,
      /* ნომრის შეცვლა ახალ თარიღს წერს, სახელის გასწორება კი ძველს ტოვებს:
         ფული მხოლოდ ნომრის მიხედვით მიდის */
      ...(before?.iban && before.iban !== checked.value
        ? { changedAt: now }
        : before?.changedAt
          ? { changedAt: before.changedAt }
          : {}),
    };
    tx.update(ref, { payout: after, updatedAt: now });
  });

  const saved = after as Vendor["payout"] | undefined;
  const previous = before as Vendor["payout"] | undefined;
  if (!saved) return { changed: false, payout: previous };

  const tail = (iban: string) => `...${iban.slice(-4)}`;
  const replaced = Boolean(previous?.iban && previous.iban !== saved.iban);
  const name = shop || "მაღაზია";
  await notify([
    {
      uid: vendorId,
      type: "vendor.payoutAccount",
      title: "საბანკო ანგარიში შეიცვალა",
      body: `შემოსავალი ახლა ${tail(saved.iban)} ანგარიშზე ჩაირიცხება (${saved.accountHolder}). თუ ეს თქვენ არ შეგიცვლიათ, დაუყოვნებლივ დაგვირეკეთ: ${COMPANY.phone}.`,
      href: "/vendor/profile#payout",
    },
    /* ადმინს მაღაზიის სახელით, როგორც ყოველ ადმინის შეტყობინებაში
       (AGENTS.md), და ძველი ნომრის ბოლოთიც, რომ ზარისას შეადაროს */
    ...(await adminUids()).map((uid) => ({
      uid,
      type: "vendor.payoutAccount" as const,
      title: replaced ? "მაღაზიამ საბანკო ანგარიში შეცვალა" : "მაღაზიამ საბანკო ანგარიში მიუთითა",
      body: replaced
        ? `${name}: ახალი ანგარიში ${tail(saved.iban)} (${saved.accountHolder}), ძველი ${tail(previous!.iban)}. გადარიცხვამდე დაურეკეთ მაღაზიას ცნობილ ნომერზე და გადაამოწმეთ.`
        : `${name}: ანგარიში ${tail(saved.iban)} (${saved.accountHolder}).`,
      href: `/admin/vendors/${vendorId}`,
    })),
  ]);
  return { changed: true, payout: saved };
}

export interface VendorApplicationInput {
  businessName: string;
  phone: string;
  description?: string;
  whatsapp?: string;
  viber?: string;
  instagram?: string;
  facebook?: string;
  website?: string;
  address?: string;
  logoUrl?: string;
  legalType: LegalType;
  legalName: string;
  taxId: string;
  /** მონიშნა თუ არა ვენდორმა თანხმობა. ვერსიას სერვერი წერს, იხილე ქვემოთ. */
  termsAccepted?: boolean;
}

function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

/**
 * ვენდორის განაცხადი.
 *
 * რატომ სერვერზე და არა კლიენტიდან, როგორც ადრე იყო: ეს დოკუმენტი
 * ხელშეკრულების დადების ერთადერთი მტკიცებულებაა. ვენდორთან ქაღალდი არსად
 * იწერება, ანუ თუ ხვალ დავა დაიწყო, ჩვენი ერთადერთი არგუმენტი იქნება
 * `acceptedTerms`. ბრაუზერიდან ნაწერი ჩანაწერი კი იმას ნიშნავს, რომ ვენდორს
 * თავად შეეძლო აერჩია, რომელ ვერსიას და რომელ თარიღს დაეთანხმებოდა.
 *
 * მყიდველთან ეს თავიდანვე სწორად გავაკეთეთ (`createOrder` ვერსიას
 * `TERMS_VERSION`-იდან თავად აწერს), ვენდორთან კი პირიქით იყო.
 */
export async function createVendorApplication(
  uid: string,
  input: VendorApplicationInput
): Promise<void> {
  if (input.termsAccepted !== true) {
    throw new VendorApplicationError("დაეთანხმეთ თანამშრომლობის წესებს");
  }

  const businessName = clean(input.businessName);
  // შემოწმება ნედლზე, შენახვა ციფრებზე (იხ. `isValidPhone`-ის კომენტარი)
  const rawPhone = input.phone ?? "";
  const phone = phoneDigits(rawPhone);
  const legalName = clean(input.legalName);
  const address = clean(input.address);

  if (businessName.length < 2) {
    throw new VendorApplicationError("შეიყვანეთ ბიზნესის სახელი");
  }
  if (!phone) {
    throw new VendorApplicationError("შეიყვანეთ საკონტაქტო ტელეფონი");
  }
  /* ეს ნომერი მაღაზიის საჯარო ნომერია და პროდუქტის გვერდზე დგას: მყიდველი
     სწორედ მას რეკავს, სანამ იყიდის. */
  if (!isValidPhone(rawPhone)) {
    throw new VendorApplicationError(PHONE_ERROR);
  }
  if (legalName.length < 2) {
    throw new VendorApplicationError("შეიყვანეთ იურიდიული დასახელება");
  }
  if (input.legalType !== "individual" && input.legalType !== "company") {
    throw new VendorApplicationError("აირჩიეთ, ფიზიკური ხართ თუ იურიდიული პირი");
  }

  /* იურიდიული პირის მისამართი პროდუქტის გვერდზე ქვეყნდება და კანონიც
     მოვაჭრის მისამართს ითხოვს. ფიზიკურ პირს ის არჩევითი რჩება, რადგან
     იქ ეს ველი ხშირად საცხოვრებელია. */
  if (input.legalType === "company" && !address) {
    throw new VendorApplicationError("იურიდიული პირისთვის მისამართი სავალდებულოა");
  }

  const checked = checkTaxId(input.taxId, input.legalType);
  if ("error" in checked) throw new VendorApplicationError(checked.error);

  const ref = adminDb.collection(COLLECTIONS.vendors).doc(uid);
  const existing = await ref.get();
  if (existing.exists) {
    throw new VendorApplicationError("განაცხადი უკვე გაგზავნილია");
  }

  /* WhatsApp და Viber ციფრებად ინახება და არა ისე, როგორც აიკრიფა:
     `wa.me` და `viber://` ბმულს ჰარიანი ნომერი ტეხს. */
  const contacts: VendorContacts = { phone };
  if (phoneDigits(input.whatsapp ?? "")) {
    contacts.whatsapp = phoneDigits(input.whatsapp ?? "");
  }
  if (phoneDigits(input.viber ?? "")) {
    contacts.viber = phoneDigits(input.viber ?? "");
  }
  if (clean(input.instagram)) contacts.instagram = clean(input.instagram);
  if (clean(input.facebook)) contacts.facebook = clean(input.facebook);

  const now = Date.now();
  const vendor: Vendor = {
    id: uid,
    ownerUid: uid,
    /* მისამართი განაცხადის მომენტიდანვე არსებობს, მაგრამ ჯერ არ არის
       გაყინული: დამტკიცებამდე ის ხელახლა გადაითვლება, რადგან განაცხადში
       დაშვებული შეცდომა ჯერ არავის უნახავს. */
    slug: await uniqueVendorSlug(businessName),
    businessName,
    contacts,
    legalType: input.legalType,
    legalName,
    taxId: checked.value,
    status: "pending",
    deliveryFee: null,
    commissionPercent: null,
    pendingBalance: 0,
    // რედაქცია სერვერიდან: მხოლოდ ჩვენ ვიცით, რომელი ტექსტი ეწერა გვერდზე
    acceptedTerms: { version: VENDOR_TERMS_VERSION, at: now },
    createdAt: now,
    updatedAt: now,
    ...(clean(input.description) ? { description: clean(input.description) } : {}),
    ...(clean(input.website) ? { website: clean(input.website) } : {}),
    ...(address ? { address } : {}),
    ...(clean(input.logoUrl) ? { logoUrl: clean(input.logoUrl) } : {}),
  };

  await ref.set(vendor);
}

/* --- ვენდორის სტატუსი და მისი პროდუქტების ხილვადობა ---

   ეს ორი ერთად უნდა მოძრაობდეს და ორივე სერვერზეა. კლიენტიდან გადმოვიდა
   ორი მიზეზით.

   პირველი, შეტყობინება: დამტკიცება ვენდორისთვის ყველაზე მნიშვნელოვანი
   ამბავია და ის მას ვერსად იგებდა. განაცხადს აგზავნიდა და პანელს
   ყოველდღიურად ხსნიდა იმის სანახავად, შეიცვალა თუ არა რამე. სხვისთვის
   შეტყობინების ჩაწერა ბრაუზერს არ შეუძლია.

   მეორე, დამტკიცება მფლობელის **როლს** ცვლის. წესები ამას მხოლოდ ადმინს
   უშვებდნენ, ანუ ხვრელი არ იყო, მაგრამ პრივილეგიის აწევა ისეთი ოპერაციაა,
   რომელსაც სერვერზე ადგილი უფრო უხდება. */

/** Firestore-ის ჩაწერის ჭერი 500-ია, ამიტომ პარტიები ინაწილება */
const BATCH_LIMIT = 450;

/** ერთი კოლექციის სტატუსის ჯგუფური შეცვლა, ჭერზე გაყოფით */
async function moveCollection(
  collectionName: string,
  vendorId: string,
  from: ModerationStatus,
  to: ModerationStatus
): Promise<number> {
  const snap = await adminDb
    .collection(collectionName)
    .where("vendorId", "==", vendorId)
    .where("status", "==", from)
    .get();
  if (snap.empty) return 0;

  const now = Date.now();
  for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
    const batch = adminDb.batch();
    for (const doc of snap.docs.slice(i, i + BATCH_LIMIT)) {
      batch.update(doc.ref, { status: to, updatedAt: now });
    }
    await batch.commit();
  }
  return snap.size;
}

/**
 * ვენდორის ყველა განცხადების სტატუსის შეცვლა.
 *
 * სერვისებიც ისევე იმალება, როგორც პროდუქტები. ეს არჩევანი არ არის: შეჩერებულ
 * მაღაზიას საიტზე ვერაფერი უნდა დარჩეს, თორემ მშობელი ჯავშნის მოთხოვნას
 * გაუგზავნის იმას, ვისაც პლატფორმაზე მუშაობა შეჩერებული აქვს.
 */
async function moveListings(
  vendorId: string,
  from: ModerationStatus,
  to: ModerationStatus
): Promise<ListingCounts> {
  const [products, services] = await Promise.all([
    moveCollection(COLLECTIONS.products, vendorId, from, to),
    moveCollection(COLLECTIONS.services, vendorId, from, to),
  ]);
  return { products, services };
}

/**
 * შეუძლია თუ არა მაღაზიას ახლა საიტზე ყოფნა.
 *
 * შეჩერება გამოქვეყნებულს მალავს (`moveListings`), მაგრამ მოდერაციაზე
 * მდგარ ნივთს არ ეხება. ადრე ადმინი ასეთ ნივთს ამტკიცებდა და შეჩერებული
 * მაღაზია ისევ საიტზე ჩნდებოდა (j6-admin AD2). ტრანზაქციაში იკითხება, რომ
 * ერთდროული შეჩერება დამტკიცებას თავიდან გაატაროს. დოკუმენტი თუ აღარ
 * არსებობს, მაღაზიაც აღარ არის.
 */
export async function vendorIsLive(
  tx: FirebaseFirestore.Transaction,
  vendorId: string
): Promise<boolean> {
  const snap = await tx.get(adminDb.collection(COLLECTIONS.vendors).doc(vendorId));
  return snap.exists && (snap.data() as Vendor).status === "approved";
}

/**
 * ადმინის ინდივიდუალური პირობები: საკომისიო და მიტანის ტარიფი.
 *
 * ადრე ადმინის ფორმა ძველ, ერთზონიან `deliveryFee`-ს წერდა, checkout კი
 * ზონების პირობებს (`delivery`) კითხულობს, ანუ ადმინის 6 ლარი არსად
 * მოქმედებდა და მყიდველი ისევ 5-ს იხდიდა (j6-admin AD5). ახლა იწერება
 * სწორედ ის, რასაც checkout კითხულობს: `delivery.tbilisi` და
 * `delivery.regions`. უფასო მიტანის ზღვარი და ვადები ვენდორისაა და
 * ხელუხლებელი რჩება. `delivery` მხოლოდ მაშინ მოდის, როცა ადმინმა ის
 * შეცვალა: შეუვსებელ ვენდორზე ცარიელი ჩაწერა თბილისში მიტანას ჩართავდა.
 *
 * ცარიელი ველის აზრი ვენდორის ფორმის იგივეა: თბილისზე პლატფორმის
 * ტარიფი, რეგიონებზე „არ მიაქვს".
 */
export async function setVendorTerms(
  vendorId: string,
  input: {
    commissionPercent: number | null;
    delivery?: { tbilisi: number | null; regions: number | null };
  },
  maxDeliveryFee: number
): Promise<Pick<Vendor, "commissionPercent" | "delivery" | "deliveryFee">> {
  const { commissionPercent, delivery } = input;
  if (
    commissionPercent !== null &&
    (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100)
  ) {
    throw new VendorStatusError("საკომისიო 0-დან 100 პროცენტამდე უნდა იყოს");
  }
  for (const fee of delivery ? [delivery.tbilisi, delivery.regions] : []) {
    if (fee !== null && (!Number.isFinite(fee) || fee < 0 || fee > maxDeliveryFee)) {
      throw new VendorStatusError(`მიტანის ტარიფი 0-დან ${maxDeliveryFee} ლარამდე უნდა იყოს`);
    }
  }

  const ref = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  const snap = await ref.get();
  if (!snap.exists) throw new VendorStatusError("ვენდორი ვერ მოიძებნა");
  const vendor = snap.data() as Vendor;

  await ref.update({
    commissionPercent,
    ...(delivery
      ? {
          "delivery.tbilisi": delivery.tbilisi,
          "delivery.regions": delivery.regions,
          // ძველი ველი აღარაფერს ნიშნავს და ეკრანზე აღარ უნდა ტყუოდეს
          deliveryFee: null,
        }
      : {}),
    updatedAt: Date.now(),
  });

  const after = (await ref.get()).data() as Vendor;

  const lines = [
    `საკომისიო: ${commissionPercent === null ? "პლატფორმის საერთო" : `${commissionPercent}%`}`,
    ...(delivery
      ? [
          `მიტანა თბილისში: ${delivery.tbilisi === null ? "პლატფორმის საერთო ტარიფით" : `${delivery.tbilisi} ₾`}`,
          `მიტანა რეგიონებში: ${delivery.regions === null ? "არ მიგაქვთ" : `${delivery.regions} ₾`}`,
        ]
      : []),
  ];
  await notify([
    {
      uid: vendor.ownerUid ?? vendorId,
      type: "vendor.terms",
      title: "თქვენი პირობები შეიცვალა",
      body: `ადმინისტრაციამ განაახლა: ${lines.join(", ")}. ახალი პირობები ახალ შეკვეთებზე მოქმედებს.`,
      href: "/vendor/profile",
    },
  ]);

  return {
    commissionPercent: after.commissionPercent ?? null,
    delivery: after.delivery,
    deliveryFee: after.deliveryFee ?? null,
  };
}

/**
 * დამტკიცება ან აღდგენა.
 *
 * ვენდორის სტატუსი და მფლობელის როლი ატომურად იცვლება, რომ შუალედური
 * მდგომარეობა არ დარჩეს. შეჩერების შემდეგ აღდგენისას ისიც ბრუნდება, რაც
 * ავტომატურად დაიმალა: მხოლოდ `suspended` პროდუქტები, ანუ ზუსტად ის, რაც
 * შეჩერებამდე გამოქვეყნებული იყო. მოდერაციაზე მდგარი ან უარყოფილი არ ირევა.
 */
export async function approveVendor(vendorId: string): Promise<ListingCounts> {
  const ref = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  const snap = await ref.get();
  if (!snap.exists) throw new VendorStatusError("ვენდორი ვერ მოიძებნა");

  const vendor = snap.data() as Vendor;
  const ownerUid = vendor.ownerUid ?? vendorId;
  const now = Date.now();

  /* მისამართი დამტკიცების მომენტში ბოლოჯერ ითვლება და იყინება: სწორედ
     ახლა ხდება მაღაზია საჯარო. ერთხელ გაყინულს აღარაფერი ცვლის, არც
     დასახელების რედაქტირება, თორემ ინსტაგრამზე გაზიარებული ბმული და
     ინდექსში მოხვედრილი ჩანაწერი 404-ზე წავიდოდა. */
  const slug = vendor.slugLockedAt
    ? vendor.slug
    : await uniqueVendorSlug(vendor.businessName, vendorId);

  const batch = adminDb.batch();
  batch.update(ref, {
    status: "approved",
    // შეჩერების მიზეზი აღდგენასთან ერთად ქრება, თორემ პანელში დარჩებოდა
    statusReason: null,
    ...(vendor.slugLockedAt ? {} : { slug, slugLockedAt: now }),
    updatedAt: now,
  });
  batch.update(adminDb.collection(COLLECTIONS.users).doc(ownerUid), {
    role: "vendor",
    updatedAt: now,
  });
  await batch.commit();

  const restored = await moveListings(vendorId, "suspended", "approved");
  /* ერთი მაღაზიის ნივთები მთელ კატალოგში იფანტება, ანუ ქეშის ნაწილობრივი
     განახლება არ არსებობს: ან ყველაფერი ახლდება, ან მაღაზია ხუთ წუთს
     ნახევრად საიტზეა. */
  if (listingTotal(restored) > 0) refreshCatalog();

  await notify([
    {
      uid: ownerUid,
      type: "vendor.approved",
      title: "მაღაზია დამტკიცდა",
      body: listingTotal(restored)
        ? `${listingSummary(restored)} ისევ საიტზეა. ახლის დამატება პანელიდან შეგიძლიათ.`
        : "ახლა უკვე შეგიძლიათ პროდუქტებისა და სერვისების დამატება. ისინი მოდერაციის შემდეგ გამოჩნდება.",
      href: "/vendor/products",
    },
  ]);

  return restored;
}

/**
 * შეჩერება ან უარყოფა.
 *
 * გამოქვეყნებული პროდუქტები კატალოგიდან ქრება. `suspended` ცალკე
 * მნიშვნელობაა და არა `rejected`: პროდუქტს არაფერი სჭირს და აღდგენისას
 * ზუსტად ის უნდა დაბრუნდეს, რაც დაიმალა.
 *
 * აბრუნებს იმას, რამდენი პროდუქტი დაიმალა, რომ ადმინმა შედეგი დაინახოს.
 */
export async function setVendorStatus(
  vendorId: string,
  status: Exclude<VendorStatus, "approved">,
  reason?: string
): Promise<ListingCounts> {
  const ref = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  const snap = await ref.get();
  if (!snap.exists) throw new VendorStatusError("ვენდორი ვერ მოიძებნა");

  const vendor = snap.data() as Vendor;
  const ownerUid = vendor.ownerUid ?? vendorId;

  await ref.update({ status, statusReason: reason || null, updatedAt: Date.now() });
  const hidden = await moveListings(vendorId, "approved", "suspended");
  const hiddenText = listingSummary(hidden);

  /* შეჩერებული მაღაზიის ნივთი საიტზე ერთი წუთითაც არ უნდა დარჩეს: სწორედ
     ამიტომ ჩერდება მაღაზია და მშობელი ამ დროს ყიდვას არ უნდა ახერხებდეს. */
  if (listingTotal(hidden) > 0) refreshCatalog();

  /* მიზეზი ტექსტში მიდის და არა მხოლოდ პანელში: ვენდორმა უნდა იცოდეს, რა
     გამოასწოროს, თორემ იგივე განაცხადს ხელახლა გამოგზავნის. */
  await notify([
    {
      uid: ownerUid,
      type: "vendor.suspended",
      title:
        status === "rejected" ? "განაცხადი უარყოფილია" : "მაღაზია შეჩერდა",
      body: reason
        ? `${reason}${hiddenText ? ` ${hiddenText} საიტიდან დროებით მოიხსნა.` : ""}`
        : hiddenText
          ? `${hiddenText} საიტიდან დროებით მოიხსნა. დაგვიკავშირდით დეტალებისთვის.`
          : "დაგვიკავშირდით დეტალებისთვის.",
      /* შეჩერებულს პანელის თავში ზოლი ხვდება: მიზეზი და რა გააკეთოს
         უკვე გადახდილ შეკვეთებზე. ადრე აქ `/vendor/profile` იყო, და ის
         ჩაკეტილ ეკრანზე მიდიოდა. უარყოფილი იქვე მიზეზს ხედავს. */
      href: "/vendor",
    },
  ]);

  return hidden;
}

/** ერთ მოთხოვნაში რამდენი მაღაზია. კალათასა და შეკვეთების სიას ამდენი ჰყოფნის. */
export const PUBLIC_VENDOR_LIMIT = 30;

/**
 * მაღაზიების საჯარო ნაწილი, ერთი წაკითხვა თითოზე.
 *
 * ველები აქ ჩამოთვლილია და არა გამოკლებული: ახალი პირადი ველი, რომელიც
 * მაღაზიას მომავალში დაემატება, ამ პასუხში თავისით არ მოხვდება. სტატუსით
 * არ იფილტრება: შეჩერებული მაღაზიის შეკვეთაც მყიდველის სიაში რჩება და
 * სახელი იქაც სჭირდება.
 */
export async function getPublicVendors(
  ids: string[]
): Promise<Record<string, PublicVendor>> {
  const unique = [...new Set(ids)].filter(Boolean).slice(0, PUBLIC_VENDOR_LIMIT);
  if (unique.length === 0) return {};

  const snaps = await adminDb.getAll(
    ...unique.map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id))
  );

  const result: Record<string, PublicVendor> = {};
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const vendor = snap.data() as Vendor;
    result[snap.id] = {
      businessName: vendor.businessName ?? "",
      ...(vendor.legalName ? { legalName: vendor.legalName } : {}),
      ...(vendor.delivery ? { delivery: vendor.delivery } : {}),
      deliveryFee: vendor.deliveryFee ?? null,
      ...(vendor.contacts?.phone ? { phone: vendor.contacts.phone } : {}),
    };
  }
  return result;
}
