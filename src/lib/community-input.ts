import { PHONE_ERROR, isValidPhone } from "@/lib/phone";
import type { AgeGroup, CommunityKind } from "@/types";

/* ==========================================================================
   რას აგზავნის დაფის ფორმა.

   იგივე მიზეზი, რაც `listing-input.ts`-სა და `blog-input.ts`-ს აქვს: ერთსა და
   იმავე ფორმას ორივე მხარე უყურებს. ბრაუზერი ავსებს, სერვერი ამოწმებს და
   ინახავს, ანუ წესები ერთ ადგილას უნდა იწერებოდეს. ორ ასლს შორის განსხვავება
   ყოველთვის ერთნაირად ჩანს: ფორმა ამბობს „გაიგზავნა", სერვერი კი უარს ამბობს.

   ეს არ არის შენახული დოკუმენტის ფორმა (`CommunityPost`): აქ არც `status`-ია,
   არც `expiresAt`, არც `searchTokens`, არც `authorUid` და არც `isHidden`.
   ისინი სერვერზე ივსება და მოთხოვნის ტანიდან არასდროს მოდის.
   ========================================================================== */

/** დაფის ფორმის ველები */
export interface CommunityPostInput {
  kind: CommunityKind;
  title: string;
  description: string;
  /** მხოლოდ ბარტერზე. გაჩუქებაზე უგულებელყოფილია */
  wants?: string;
  images: string[];
  city: string;
  ageGroups: AgeGroup[];
  parentCategoryId: string | null;
  contactPhone: string;
}

export const TITLE_MIN = 4;
export const TITLE_MAX = 80;
export const DESCRIPTION_MIN = 10;
export const DESCRIPTION_MAX = 1500;
export const WANTS_MAX = 200;

/**
 * ფოტოების ჭერი.
 *
 * ოთხი და არა რვა: დერეფანში მდგარ ნივთს კატალოგის გალერეა არ სჭირდება,
 * ხოლო ტელეფონიდან ატვირთვა ყოველი დამატებული ფოტოთი უფრო მოსაწყენი ხდება.
 * სამი კუთხე და ერთი დეფექტის ახლო ხედი სრულიად საკმარისია.
 */
export const MAX_IMAGES = 4;

/**
 * რამდენი აქტიური განცხადება ერთ ანგარიშზე.
 *
 * ეს არ არის დამალული სიხშირის ზღვარი, არამედ გასაგები წესი, რომელიც
 * ეკრანზე წერია: სამი ერთდროულად. მაღაზიას, რომელიც დაფას უფასო ვიტრინად
 * გაიაზრებს, ის მოცულობას უჭრის.
 *
 * ხაზგასმით: ეს კომერციულობას **არ** აკონტროლებს. სამი სარეკლამო განცხადება
 * მაინც სამი რეკლამაა და ლიმიტს ზუსტად ჯდება. მას მხოლოდ ადმინი იჭერს,
 * სწორედ ამიტომ მისდის შეტყობინება ყოველ ახალ განცხადებაზე.
 */
export const MAX_ACTIVE_POSTS = 3;

/**
 * რამდენ დღეს ცოცხლობს განცხადება.
 *
 * ოცდაათი დღე C2C-ზე სტანდარტია. თოთხმეტი მომხმარებელს ღლის განახლების
 * თხოვნით, სამოცი კი დაფას მკვდარი განცხადებებით ავსებს, ანუ ზუსტად იმ
 * პრობლემას აბრუნებს, რომლის გამოც ვადა არსებობს.
 */
export const COMMUNITY_DAYS = 30;

/** რამდენი დღით ადრე შევახსენოთ ავტორს. სამი დღე რეაგირებისთვის საკმარისია */
export const REMIND_BEFORE_DAYS = 3;

export const DAY_MS = 86_400_000;

/**
 * ფორმის შემოწმება.
 *
 * ერთი ფუნქცია ორივე მხარისთვის. აბრუნებს ქართულ ტექსტს ან `null`-ს, და
 * ტექსტი პირდაპირ ეკრანზე გამოსატანია: შეცდომა უნდა თქვას, რა მოხდა და
 * რა ქნას.
 */
export function validateCommunityPost(
  input: CommunityPostInput
): string | null {
  if (input.kind !== "giveaway" && input.kind !== "barter") {
    return "აირჩიეთ, ჩუქნით თუ ცვლით.";
  }

  const title = input.title.trim();
  if (title.length < TITLE_MIN) return "სათაური ძალიან მოკლეა.";
  if (title.length > TITLE_MAX) {
    return `სათაური ${TITLE_MAX} სიმბოლოზე გრძელია.`;
  }

  const description = input.description.trim();
  if (description.length < DESCRIPTION_MIN) {
    return "დაწერეთ, რა მდგომარეობაშია ნივთი. ერთი წინადადებაც კმარა.";
  }
  if (description.length > DESCRIPTION_MAX) {
    return `აღწერა ${DESCRIPTION_MAX} სიმბოლოზე გრძელია.`;
  }

  /* ბარტერი ორმხრივია: „მაქვს ეტლი" ნახევარი ინფორმაციაა და მკითხველს
     არაფერს ეუბნება იმაზე, აქვს თუ არა მას ის, რაც ავტორს სჭირდება. */
  if (input.kind === "barter") {
    const wants = (input.wants ?? "").trim();
    if (!wants) return "მიუთითეთ, რის სანაცვლოდ ცვლით.";
    if (wants.length > WANTS_MAX) {
      return `„სანაცვლოდ" ${WANTS_MAX} სიმბოლოზე გრძელია.`;
    }
  }

  if (input.images.length > MAX_IMAGES) {
    return `ფოტო მაქსიმუმ ${MAX_IMAGES}-ია.`;
  }

  if (!input.city.trim()) return "აირჩიეთ ქალაქი.";

  /* ასაკი სავალდებულოა იმავე მიზეზით, რის გამოც კატალოგში: მშობელი
     ასაკით ეძებს და არა კატეგორიით. ასაკის გარეშე განცხადება ფილტრში
     არასდროს გამოჩნდება, ანუ ის თითქმის უხილავია. */
  if (input.ageGroups.length === 0) {
    return "აირჩიეთ, რა ასაკს შეეფერება.";
  }

  /* ნომრის წესი `src/lib/phone.ts`-შია და აქ არ მეორდება: იგივე წესი ექვს
     ადგილას იკრიბება (შეკვეთა, ჯავშანი, პარტნიორის განაცხადი, პროფილი) და
     მეშვიდე ასლი მათ ერთ დღეს დააშორებდა. */
  if (!isValidPhone(input.contactPhone)) return PHONE_ERROR;

  return null;
}
