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
  backToModeration: boolean;
  stock: number;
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
