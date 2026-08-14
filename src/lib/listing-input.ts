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

/** პროდუქტის ფორმის ველები */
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
