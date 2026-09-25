import type { SiteCopy } from "@/types";

/**
 * ნაგულისხმევი ტექსტები, კლიენტისა და სერვერისთვის საერთო.
 *
 * ცალკე ფაილშია და არა `src/lib/server/copy.ts`-ში, სადაც ლოგიკურად
 * ეკუთვნის: ის ფაილი `server-only`-ს იმპორტავს, ადმინის ფორმას კი ეს
 * ტექსტები placeholder-ებად სჭირდება ბრაუზერში. ერთი წყარო, ორი მომხმარებელი.
 */
export const DEFAULT_SITE_COPY: SiteCopy = {
  heroTitleLine1: "ყველაფერი ბავშვებისთვის,",
  heroTitleLine2: "ერთ სივრცეში",
  heroSubtitle:
    "შემოწმებული ქართული მაღაზიები, ერთი კალათა, ერთი გადახდა. მოძებნეთ ზუსტად ბავშვის ასაკის მიხედვით.",
  communityTitle: "გაჩუქება და ძებნა",
  communityDescription:
    "გაუზიარეთ ნივთები, რომლებიც აღარ გჭირდებათ, ან იპოვეთ საჭირო ნივთი სხვა მშობლებისგან. განცხადების განთავსება სრულიად უფასოა.",
  categoriesSectionTitle: "განყოფილებები",
  latestProductsSectionTitle: "ბოლოს დამატებული",
  catalogDefaultTitle: "ყველა პროდუქტი",
  marqueeItems: [],
  updatedAt: 0,
};
