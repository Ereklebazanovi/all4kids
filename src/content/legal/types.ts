/* ==========================================================================
   სამართლებრივი დოკუმენტის სტრუქტურა.

   ტექსტი აკრეფილი კონტენტია და არა markdown ფაილი: ასე მას იგივე
   ტიპოგრაფია და იგივე ტოკენები ხვდება, რაც დანარჩენ საიტს, და ბმულები
   ნამდვილი `Link`-ებია და არა სტრიქონები.

   `text`-ში დაშვებულია ორი მარტივი აღნიშვნა: `**მუქი**` და
   `[ბმული](/misamarti)`. მეტი განზრახ არა: სამართლებრივ ტექსტს ცხრილი,
   სია და მუქი შრიფტი ჰყოფნის.
   ========================================================================== */

export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "list"; items: string[] }
  | { type: "table"; head: [string, string]; rows: [string, string][] };

export interface LegalArticle {
  /** მუხლის ნომერი. `#muxli-8` ბმულიც მისგან იწერება */
  number: number;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  title: string;
  /** ვერსია ინახება შეკვეთაზეც: ვიცოდეთ, რას დაეთანხმა მყიდველი */
  version: string;
  effectiveFrom: string;
  updatedAt: string;
  /** შესავალი აბზაცები სათაურის ქვეშ */
  intro: string[];
  articles: LegalArticle[];
}
