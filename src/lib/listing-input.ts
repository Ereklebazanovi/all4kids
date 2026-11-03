import type { AgeGroup, Gender } from "@/types";

/* ==========================================================================
   რას აგზავნის ვენდორის ფორმა.

   ცალკე ფაილში იმიტომ, რომ ერთსა და იმავე ფორმას ორივე მხარე უყურებს:
   ბრაუზერი ავსებს, სერვერი ამოწმებს და ინახავს. თუ ეს ტიპი კლიენტის
   სერვისში დარჩებოდა, სერვერს მისი იმპორტი მოუწევდა იმ მოდულიდან, სადაც
   `firebase/firestore` წერია, ხოლო თუ სერვერზე იქნებოდა, კლიენტი
   `server-only`-ს შემოიტანდა. აქ ორივე თავისუფლად აღწევს.

   ეს არ არის შენახული დოკუმენტის ფორმა (`Product`, `Service`): აქ არც
   სტატუსია, არც `vendorId` და არც ფილტრაციის დუბლირებული ველები. ისინი
   მხოლოდ სერვერზე ივსება და ვენდორის ხელით არასდროს მოდის.
   ========================================================================== */

/**
 * უსაფრთხოების გაფრთხილების ზღვარი.
 *
 * ერთადერთი რიცხვი, რომელსაც ფორმაც კითხულობს (`maxLength` და მთვლელი)
 * და სერვერიც (`listingSafetyWarning`). ორი ასლი იმას ნიშნავდა, რომ
 * ვენდორი ერთ ზღვარს ხედავს და მეორე ჭრის ტექსტს.
 */
export const SAFETY_LIMIT = 120;

/**
 * პროდუქტისა და მომსახურების ფოტოს მოკლე მხარე, პიქსელებში.
 *
 * გვერდზე მთავარი ფოტო 900 პიქსელით იხატება, ანუ 64 პიქსელიანი ხატულა
 * იქ ბუნდოვან ლაქად ჩანს (შემოწმება, 03.11.2026). ზღვარი ბრაუზერშია და არა
 * სერვერზე, განზრახ: ეს ხარისხის საკითხია და არა უსაფრთხოების, ფორმის
 * გვერდის ავლით პატარა ფოტო მხოლოდ ვენდორს აზარალებს და მოდერაციაში მაინც
 * ჩანს. მიმოწერასა და დაფას ზღვარი არ აქვს: იქ პატარა ფოტოც სჯობს არაფერს.
 */
export const MIN_PHOTO_SIDE = 500;

/** პროდუქტის ფორმის ველები */
export interface ProductInput {
  name: string;
  description: string;
  price: number;
  salePrice: number | null;
  images: string[];
  categoryId: string;
  stock: number;
  /** რედაქტირებისას ნანახი მარაგი. სერვერი მხოლოდ სხვაობას ამატებს. */
  stockSeen?: number;
  ageGroups: AgeGroup[];
  gender: Gender;
  brand?: string;
  tags?: string[];
  /** კომერციული გარანტია თვეებში. null → ვენდორს გარანტია არ აქვს */
  warrantyMonths?: number | null;
  /**
   * უსაფრთხოების გაფრთხილება, არჩევითი, მაქსიმუმ 120 სიმბოლო.
   *
   * ზღვარი აქ არის და არა მხოლოდ ფორმის `maxLength`-ში: `maxLength`
   * თავაზიანობაა და მოთხოვნის სხეულში ნებისმიერი სიგრძე შეიძლება მოვიდეს.
   */
  safetyWarning?: string;
}

/** შენახვის პასუხი, მარაგი იმავე ტრანზაქციიდან, რომელმაც პროდუქტი ჩაწერა. */
export interface ProductUpdateResult {
  /** უარყოფილი ნივთი გასწორდა და ხელახლა რიგშია */
  backToModeration: boolean;
  /** დამტკიცებული ნივთის შიგთავსი შემოწმებას ელოდება, საიტზე ძველი ვერსია ჩანს */
  changesPending: boolean;
  stock: number;
}

/** სერვისის შენახვის პასუხი, იგივე აზრით */
export interface ServiceUpdateResult {
  backToModeration: boolean;
  changesPending: boolean;
}

/** სერვისის ფორმის ველები */
export interface ServiceInput {
  name: string;
  description: string;
  /** საორიენტაციო ფასი თავისუფალი ტექსტით: „50₾ საათი", „30-დან 80₾-მდე" */
  priceInfo: string;
  images: string[];
  categoryId: string;
  cities: string[];
  ageGroups: AgeGroup[];
  tags?: string[];
}

/** ნივთის ტიპი ცვლილების რიგში; კოლექციის სახელს ემთხვევა */
export type ListingKind = "products" | "services";

/**
 * შიგთავსი, რომელსაც ადმინი ამოწმებს: დამტკიცებულ ნივთზე მისი ცვლილება
 * შემოწმებას ელოდება (`listing-revisions.ts`). ფასი, მარაგი და დანარჩენი
 * აქ განზრახ არ არის.
 */
export interface ListingContent {
  name: string;
  description: string;
  images: string[];
  /** მხოლოდ პროდუქტს აქვს */
  safetyWarning?: string;
}

/** ცვლილება ადმინის რიგისთვის: საიტზე რაც ჩანს და რაც ელოდება */
export interface RevisionRow {
  kind: ListingKind;
  listingId: string;
  vendorId: string;
  vendorName: string;
  slug: string;
  live: ListingContent;
  proposed: ListingContent;
  submittedAt: number;
}
