import type { MarqueeItem } from "@/types";

/* ==========================================================================
   მორბენალი სტრიქონის ჩანაწერის კონტრაქტი (ROADMAP C4).

   ერთი ფაილი და სამი მომხმარებელი: სერვერი ინახავს (`src/lib/server/copy.ts`),
   ადმინის ფორმა კითხულობს და ავსებს (`src/services/copy.ts`), ჩვენება კი
   იმავე ზღვრებს ეყრდნობა. ცალკეა და არა `server/copy.ts`-ში, რადგან ის
   `server-only`-ს იმპორტავს, ფორმა კი ბრაუზერშია.
   ========================================================================== */

/** ROADMAP C4-ის წესი: მაქსიმუმ ხუთი ჩანაწერი */
export const MAX_MARQUEE_ITEMS = 5;

/** ჩანაწერი ერთ ხაზზე დგას, ანუ წინადადება და არა აბზაცი */
export const MAX_MARQUEE_TEXT = 80;

/** ბეიჯი ერთი სიტყვაა. ორი სიტყვა ჩიპს ტექსტზე განიერს ხდის */
export const MAX_MARQUEE_BADGE = 15;

/** მისამართი: საკუთარი გვერდები ამაზე გრძელი არსად გვაქვს */
export const MAX_MARQUEE_HREF = 120;

/**
 * მისამართი მხოლოდ საიტის შიგნით.
 *
 * ჩანაწერს ადმინი წერს, ანუ ნდობა აქ თითქოს პრობლემა არაა, მაგრამ ეს ველი
 * პირდაპირ `href`-ში ჯდება: `javascript:`-ით დაწყებული სტრიქონი მთავარ
 * გვერდზე შესრულებადი კოდია, `//example.com` კი სხვა საიტია, რომელიც
 * საკუთარ საიტად გამოიყურება. ერთი ჩაწერილი წესი ორივეს ხურავს, და
 * არაფერს გვიშლის: სტრიქონი მთავარ გვერდზე დგას და საკუთარ გვერდებზე
 * უნდა მიდიოდეს.
 */
export function isInternalPath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//");
}

/**
 * ბაზიდან წაკითხულის გასწორება.
 *
 * ძველი ფორმატი (`string[]`) ავტომატურად ახალში გადადის. მიგრაცია ამიტომ
 * არ დაწერილა: ორი შესაძლო ფორმა ისედაც ერთ ფუნქციაში იკითხება, ხოლო
 * მიგრაცია, რომელიც ერთხელ გაირბენს, მაინც ტოვებს იმ დოკუმენტს, რომელიც
 * მისი გაშვების შემდეგ ძველი კოდიდან ჩაიწერა.
 *
 * ცარიელტექსტიანი ჩანაწერი ქრება: ჩიპი, რომელსაც სათქმელი არ აქვს,
 * ეკრანზე ცარიელი ბუშტია.
 */
export function normalizeMarqueeItems(value: unknown): MarqueeItem[] {
  if (!Array.isArray(value)) return [];

  const items: MarqueeItem[] = [];
  for (const raw of value) {
    // ძველი ფორმატი: უბრალო სტრიქონი
    if (typeof raw === "string") {
      const text = raw.trim();
      if (text) items.push({ text });
      continue;
    }
    if (!raw || typeof raw !== "object") continue;

    const source = raw as Partial<MarqueeItem>;
    const text = typeof source.text === "string" ? source.text.trim() : "";
    if (!text) continue;

    const badge = typeof source.badge === "string" ? source.badge.trim() : "";
    const href = typeof source.href === "string" ? source.href.trim() : "";
    items.push({
      text,
      ...(badge ? { badge } : {}),
      ...(href && isInternalPath(href) ? { href } : {}),
    });
  }
  return items;
}
